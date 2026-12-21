import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { sumCents } from '../../../core/money/money';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { readAutomations } from '../../settings/infrastructure/financial-settings-repository';
import {
  checkPayment,
  type PaymentAction,
  type PaymentEvent,
  type PaymentInput,
} from '../domain/invoice-payment';
import { readInvoice } from './credit-invoice-repository';

const columns =
  'id,invoice_id AS invoiceId,action,account_id AS accountId,effective_on AS effectiveOn,amount_cents AS amountCents,cycle_start AS cycleStart,recorded_at AS recordedAt';
const stale = 'A fatura foi alterada. Reabra os detalhes para conferir.';
async function latest(db: DatabaseReader, invoiceId: string) {
  return db.getFirstAsync<PaymentEvent>(
    `SELECT ${columns} FROM invoice_payments WHERE invoice_id=? ORDER BY id DESC LIMIT 1`,
    invoiceId,
  );
}
async function record(
  db: TransactionConnection,
  action: PaymentAction,
  data: Omit<PaymentEvent, 'id' | 'action' | 'recordedAt'>,
) {
  const recordedAt = new Date().toISOString();
  const result = await db.runAsync(
    `INSERT INTO invoice_payments(invoice_id,action,account_id,amount_cents,effective_on,cycle_start,recorded_at) VALUES (?,?,?,?,?,?,?)`,
    data.invoiceId,
    action,
    data.accountId,
    data.amountCents,
    data.effectiveOn,
    data.cycleStart,
    recordedAt,
  );
  return { ...data, id: result.lastInsertRowId, action, recordedAt };
}

async function settle(
  db: TransactionConnection,
  input: PaymentInput,
  today: string,
  action: Exclude<PaymentAction, 'undo'>,
) {
  const invoice = await readInvoice(db, input.invoiceId);
  const previous = await latest(db, input.invoiceId);
  if ((previous?.id ?? null) !== input.previousId) throw new Error(stale);
  if (action === 'correction') {
    if (!invoice.paidOn || !previous || previous.action === 'undo') throw new Error(stale);
    if (previous.accountId === input.accountId && previous.effectiveOn === input.effectiveOn)
      throw new Error('Nenhuma alteração no pagamento.');
  } else if (invoice.paidOn) throw new Error('Fatura já paga.');
  const totals = await db.getFirstAsync<{ total: number; last: string | null }>(
    'SELECT SUM(amount_cents) AS total, MAX(date) AS last FROM expenses WHERE invoice_id=? AND cancelled=0',
    input.invoiceId,
  );
  if (!totals?.last) throw new Error('A fatura não tem compras ativas.');
  const effectiveOn = checkPayment(input, today, totals.last, totals.total);
  const account = await db.getFirstAsync<{ archived: number }>(
    'SELECT archived FROM accounts WHERE id=?',
    input.accountId,
  );
  if (!account || account.archived) throw new Error('Selecione uma conta de pagamento ativa.');
  const cycle = resolveFinancialCycle(effectiveOn, await readRules(db));
  return record(db, action, {
    invoiceId: input.invoiceId,
    accountId: input.accountId,
    amountCents: totals.total,
    effectiveOn,
    cycleStart: cycle.start,
  });
}

type Listener = () => void;
const listeners = new WeakMap<DatabaseSession, Set<Listener>>();
export class InvoicePaymentRepository {
  constructor(private readonly session: DatabaseSession) {}
  subscribe(listener: Listener) {
    const current = listeners.get(this.session) ?? new Set<Listener>();
    current.add(listener);
    listeners.set(this.session, current);
    return () => {
      current.delete(listener);
    };
  }
  private notify() {
    listeners.get(this.session)?.forEach((cb) => cb());
  }
  history(invoiceId: string) {
    return this.session.read((db) =>
      db.getAllAsync<PaymentEvent>(
        `SELECT ${columns} FROM invoice_payments WHERE invoice_id=? ORDER BY id DESC`,
        invoiceId,
      ),
    );
  }
  async pay(input: PaymentInput, today: string) {
    const result = await this.session.transaction((db) => settle(db, input, today, 'manual'));
    this.notify();
    return result;
  }
  async correct(input: PaymentInput, today: string) {
    const result = await this.session.transaction((db) => settle(db, input, today, 'correction'));
    this.notify();
    return result;
  }
  async undo(invoiceId: string, previousId: number) {
    const result = await this.session.transaction(async (db) => {
      const current = await latest(db, invoiceId);
      if (!current || current.id !== previousId || current.action === 'undo')
        throw new Error(stale);
      return record(db, 'undo', current);
    });
    this.notify();
    return result;
  }
  listForCycle(date: string) {
    return this.session.read(async (db) => {
      const cycle = resolveFinancialCycle(date, await readRules(db));
      const payments = await db.getAllAsync<PaymentEvent>(
        `SELECT ${columns} FROM active_invoice_payments WHERE effective_on>=? AND effective_on<? ORDER BY effective_on,id`,
        cycle.start,
        cycle.endExclusive,
      );
      return { cycle, payments, totalCents: sumCents(payments.map((p) => p.amountCents)) };
    });
  }
  // Consolidated cash through today for the modules already available. Credit purchases never count twice.
  cashAfterPayments(today: string) {
    parseFinancialDate(today);
    return this.session.read(async (db) => {
      const opening = await db.getFirstAsync<{ start_date: string; amount_cents: number }>(
        'SELECT start_date,amount_cents FROM opening_balance WHERE id=1',
      );
      if (!opening || opening.start_date > today) return null;
      const rows = await db.getAllAsync<{ amount: number }>(
        `SELECT amount_cents AS amount FROM income WHERE cancelled=0 AND date BETWEEN ? AND ?
        UNION ALL SELECT -amount_cents FROM expenses WHERE cancelled=0 AND payment_method<>'credit' AND date BETWEEN ? AND ?
        UNION ALL SELECT -amount_cents FROM active_invoice_payments WHERE effective_on BETWEEN ? AND ?`,
        opening.start_date,
        today,
        opening.start_date,
        today,
        opening.start_date,
        today,
      );
      return sumCents([opening.amount_cents, ...rows.map((row) => row.amount)]);
    });
  }
  async reconcile(today: string) {
    parseFinancialDate(today);
    const count = await this.session.transaction(async (db) => {
      if (!(await readAutomations(db)).autoPayInvoices) return 0;
      const due = await db.getAllAsync<{ id: string; account: string; due: string; total: number }>(
        `
        SELECT i.id,c.payment_account_id AS account,i.due_date AS due,SUM(e.amount_cents) AS total
        FROM credit_invoices i JOIN credit_cards c ON c.id=i.card_id
        JOIN accounts a ON a.id=c.payment_account_id JOIN expenses e ON e.invoice_id=i.id AND e.cancelled=0
        WHERE i.paid_on IS NULL AND i.due_date<=? AND c.auto_pay=1 AND c.archived=0 AND a.archived=0
          AND NOT EXISTS(SELECT 1 FROM invoice_payments h WHERE h.invoice_id=i.id)
        GROUP BY i.id,c.payment_account_id,i.due_date ORDER BY i.due_date,i.id`,
        today,
      );
      for (const row of due) {
        await settle(
          db,
          {
            invoiceId: row.id,
            accountId: row.account,
            effectiveOn: row.due,
            expectedCents: row.total,
            previousId: null,
          },
          today,
          'automatic',
        );
      }
      return due.length;
    });
    if (count) this.notify();
    return count;
  }
}
