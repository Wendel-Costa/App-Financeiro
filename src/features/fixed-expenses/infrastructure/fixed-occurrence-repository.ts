import { readCashPosition } from '../../../core/money/cash-position';
import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { requirePositiveCents, sumCents } from '../../../core/money/money';
import { InsufficientCreditError } from '../../credit-cards/domain/credit-limit';
import { assertInvoiceUnpaid } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import { insertFixedExpense } from '../../expenses/infrastructure/expense-repository';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  readAutomations,
  readFixedAutoFrom,
} from '../../settings/infrastructure/financial-settings-repository';
import { planFixedExpenseCharges } from '../domain/fixed-expense';
import {
  summarizeOccurrences,
  withFixedReserves,
  type FixedOccurrence,
  type OccurrenceKey,
} from '../domain/fixed-occurrence';
import { readFixedExpenseHistories } from './fixed-expense-repository';

type Flags = 'manualOnly' | 'autoPay' | 'adjusted' | 'reserveEnabled';
type Row = Omit<FixedOccurrence, Flags> & Record<Flags, number>;
function convert(row: Row): FixedOccurrence {
  return {
    ...row,
    autoPay: row.autoPay === 1,
    manualOnly: row.manualOnly === 1,
    adjusted: row.adjusted === 1,
    reserveEnabled: row.reserveEnabled === 1,
  };
}
async function get(db: DatabaseReader, id: number): Promise<FixedOccurrence> {
  const row = await db.getFirstAsync<Row>('SELECT * FROM fixed_expense_schedule WHERE id=?', id);
  if (!row) throw new Error('Cobrança não encontrada.');
  return convert(row);
}

async function check(db: DatabaseReader, key: OccurrenceKey, state: 'pending' | 'paid') {
  const item = await get(db, key.id);
  if (item.version !== key.version || item.state !== state)
    throw new Error('A cobrança foi alterada. Atualize os dados.');
  return item;
}

async function schedule(db: TransactionConnection, today: string) {
  const date = parseFinancialDate(today);
  const rules = await readRules(db);
  if (!rules.length) return { created: 0, updated: 0 };
  const current = resolveFinancialCycle(date, rules);
  let updated = 0;
  async function update(
    sql: string,
    ...params: Parameters<TransactionConnection['runAsync']> extends [string, ...infer P]
      ? P
      : never
  ) {
    updated += (await db.runAsync(sql, ...params)).changes;
  }
  const reserve = Number((await readAutomations(db)).reserveFixedExpenses);
  // Only the open cycle follows a change of preference. Earlier cycles keep their stored choice.
  await update(
    `UPDATE fixed_expense_occurrences SET reserve_enabled=?,version=version+1
    WHERE cycle_start=? AND state='pending' AND reserve_enabled<>?`,
    reserve,
    current.start,
    reserve,
  );
  const histories = await readFixedExpenseHistories(db);
  if (!histories.length) return { created: 0, updated };
  const existing = await db.getAllAsync<Row>('SELECT * FROM fixed_expense_schedule');
  const byMonth = new Map(existing.map((row) => [row.fixedExpenseId + row.month, row]));
  const byId = new Map(histories.map((history) => [history[0]?.id, history]));
  for (const row of existing) {
    if (!row.adjusted || row.manualOnly || (row.state !== 'pending' && row.state !== 'withdrawn'))
      continue;
    const history = byId.get(row.fixedExpenseId);
    const rule = history
      ?.slice()
      .reverse()
      .find((r) => r.effectiveFrom <= row.dueDate);
    const enabled =
      rule &&
      rule.state === 'active' &&
      row.dueDate >= rule.startDate &&
      (!rule.endDate || row.dueDate <= rule.endDate);
    const state = enabled ? 'pending' : 'withdrawn';
    if (row.state !== state) {
      await update(
        'UPDATE fixed_expense_occurrences SET state=?,warning=NULL,reserve_enabled=?,version=version+1 WHERE id=?',
        state,
        reserve,
        row.id,
      );
    }
  }
  let created = 0;
  for (const history of histories) {
    const first = history[0];
    if (!first || first.effectiveFrom >= current.endExclusive) continue;
    const charges = planFixedExpenseCharges(history, first.effectiveFrom, current.endExclusive);
    for (const charge of charges) {
      const { fixedExpenseId, month, dueDate, revisionId, input } = charge;
      const key = fixedExpenseId + month;
      const old = byMonth.get(key);
      byMonth.delete(key);
      if (
        old &&
        (old.state === 'paid' || old.state === 'cancelled' || old.adjusted || old.manualOnly)
      )
        continue;
      if (
        old &&
        old.state === 'pending' &&
        old.revisionId === revisionId &&
        old.dueDate === dueDate
      )
        continue;
      const cycle = resolveFinancialCycle(dueDate, rules);
      if (old) {
        await update(
          `UPDATE fixed_expense_occurrences SET revision_id=?,due_date=?,cycle_start=?,
            amount_cents=?,reserve_enabled=?,state='pending',warning=NULL,version=version+1 WHERE id=?`,
          revisionId,
          dueDate,
          cycle.start,
          input.amountCents,
          reserve,
          old.id,
        );
      } else {
        await db.runAsync(
          `INSERT INTO fixed_expense_occurrences
          (fixed_expense_id,revision_id,month,due_date,cycle_start,amount_cents,reserve_enabled)
          VALUES (?,?,?,?,?,?,?)`,
          fixedExpenseId,
          revisionId,
          month,
          dueDate,
          cycle.start,
          input.amountCents,
          reserve,
        );
        created++;
      }
    }
  }
  // A pause, new end date or change of billing day can remove a previously projected charge.
  // Keep its identity so a resumed schedule can reuse it. Explicit skips are terminal.
  for (const row of byMonth.values()) {
    if (
      row.state === 'pending' &&
      !row.adjusted &&
      !row.manualOnly &&
      row.dueDate < current.endExclusive
    ) {
      await update(
        "UPDATE fixed_expense_occurrences SET state='withdrawn',warning=NULL,version=version+1 WHERE id=?",
        row.id,
      );
    }
  }
  return { created, updated };
}

async function post(
  db: TransactionConnection,
  item: FixedOccurrence,
  paidOn: string,
  today: string,
  action: 'automatic' | 'manual' | 'correction',
) {
  await insertFixedExpense(
    db,
    {
      date: paidOn,
      name: item.name,
      amountCents: item.amountCents,
      categoryId: item.categoryId,
      paymentMethod: item.paymentMethod,
      accountId: item.accountId,
      ...(item.cardId ? { cardId: item.cardId } : {}),
      description: item.notes,
      kind: 'expense',
    },
    today,
    item.id,
    action,
  );
}

async function reverse(db: TransactionConnection, item: FixedOccurrence) {
  if (item.invoiceId) await assertInvoiceUnpaid(db, item.invoiceId);
  const result = await db.runAsync(
    `UPDATE expenses SET cancelled=1,updated_at=?
    WHERE id=? AND fixed_occurrence_id=? AND cancelled=0 AND origin='fixed'`,
    new Date().toISOString(),
    item.expenseId,
    item.id,
  );
  if (result.changes !== 1) throw new Error('Pagamento não encontrado.');
}

function paymentWarning(error: unknown): string | null {
  if (error instanceof InsufficientCreditError) return 'Limite insuficiente.';
  if (
    error instanceof Error &&
    [
      'Selecione uma categoria ativa.',
      'Selecione uma conta ativa.',
      'Selecione um cartão ativo.',
      'As contas do cartão devem estar ativas.',
      'A data pertence a uma fatura já paga.',
    ].includes(error.message)
  )
    return error.message;
  return null;
}

// Called by the scheduled-payment coordinator in the same SQLite transaction.
// Settle older invoices before charging later dates after a long absence.
export async function reconcileFixedOccurrences(
  db: TransactionConnection,
  today: string,
  settleEarlier?: (before: string) => Promise<void>,
) {
  const scheduled = await schedule(db, today);
  const { created } = scheduled;
  let updated = scheduled.updated;
  let posted = 0;
  const warnings: { id: number; name: string; message: string }[] = [];
  const preferences = await readAutomations(db);
  const from = preferences.autoPayFixedExpenses
    ? ((await readFixedAutoFrom(db)) ?? '0001-01-01')
    : null;
  const rows = await db.getAllAsync<Row>(
    `SELECT * FROM fixed_expense_schedule
      WHERE state='pending' AND dueDate BETWEEN COALESCE((SELECT value FROM settings WHERE key='fixed_auto_since:'||fixedExpenseId),?) AND ? AND autoPay=1 AND manualOnly=0
      ORDER BY dueDate,fixedExpenseId`,
    from,
    today,
  );
  let lastCreditDate = '';
  for (const row of rows) {
    if (settleEarlier && row.cardId && row.dueDate !== lastCreditDate) {
      await settleEarlier(row.dueDate);
      lastCreditDate = row.dueDate;
    }
    await db.execAsync('SAVEPOINT fixed_payment');
    try {
      await post(db, convert(row), row.dueDate, today, 'automatic');
      posted++;
    } catch (error) {
      await db.execAsync('ROLLBACK TO fixed_payment');
      const warning = paymentWarning(error);
      if (!warning) throw error;
      updated += (
        await db.runAsync(
          `UPDATE fixed_expense_occurrences SET warning=?,version=version+1
          WHERE id=? AND warning IS NOT ?`,
          warning,
          row.id,
          warning,
        )
      ).changes;
      warnings.push({ id: row.id, name: row.name, message: warning });
    } finally {
      await db.execAsync('RELEASE fixed_payment');
    }
  }
  return { created, posted, warnings, ...(updated ? { updated } : {}) };
}

export async function readCycleOccurrences(db: DatabaseReader, cycleStart: string) {
  return (
    await db.getAllAsync<Row>(
      `SELECT * FROM fixed_expense_schedule WHERE cycleStart=? AND state<>'withdrawn' ORDER BY dueDate,name,id`,
      cycleStart,
    )
  ).map(convert);
}

export class FixedOccurrenceRepository {
  constructor(private readonly session: DatabaseSession) {}
  reconcile(today: string) {
    return this.session.transaction((db) => reconcileFixedOccurrences(db, today));
  }
  get(id: number) {
    return this.session.read((db) => get(db, id));
  }
  async listForCycle(date: string, today: string, materialize = true) {
    const read = async (db: DatabaseReader) => {
      const cycle = resolveFinancialCycle(date, await readRules(db));
      const items = await readCycleOccurrences(db, cycle.start);
      return { cycle, items, ...summarizeOccurrences(items, today) };
    };
    // The UI reads after the central automation service; legacy explicit callers
    // may still materialize the schedule, without recording payments.
    if (!materialize) return this.session.read(read);
    return this.session.transaction(async (db) => {
      await schedule(db, today);
      return read(db);
    });
  }
  /** Read-only future projection; a final or manually adjusted competence is not projected a second
   * time after a billing-day change. Replaceable projections follow revisions. */
  previewForCycle(date: string, today: string) {
    return this.session.read(async (db) => {
      const rules = await readRules(db);
      const cycle = resolveFinancialCycle(date, rules);
      if (cycle.start <= parseFinancialDate(today))
        throw new Error('Selecione um ciclo futuro para a previsão.');
      const existing = await db.getAllAsync<{ fixedExpenseId: string; month: string }>(
        "SELECT fixedExpenseId, month FROM fixed_expense_schedule WHERE state IN ('paid','cancelled') OR adjusted=1 OR manualOnly=1",
      );
      const keys = new Set(existing.map((row) => row.fixedExpenseId + row.month));
      const charges = (await readFixedExpenseHistories(db))
        .flatMap((history) => planFixedExpenseCharges(history, cycle.start, cycle.endExclusive))
        .filter((charge) => !keys.has(charge.fixedExpenseId + charge.month))
        .sort(
          (a, b) =>
            a.dueDate.localeCompare(b.dueDate) || a.fixedExpenseId.localeCompare(b.fixedExpenseId),
        );
      return {
        cycle,
        charges,
        plannedCents: sumCents(charges.map((charge) => charge.input.amountCents)),
      };
    });
  }

  // Only real outflows plus outstanding non-credit reserves are commitments.
  // Each paid fixed expense is already part of expenses, exactly once.
  budget(today: string) {
    return this.session.transaction(async (db) => {
      await schedule(db, today);
      const cycle = resolveFinancialCycle(today, await readRules(db));
      const { cashCents: cash, outflowsCents: outflows } = await readCashPosition(
        db,
        today,
        cycle.start,
      );
      const { reservedCents } = summarizeOccurrences(
        await readCycleOccurrences(db, cycle.start),
        today,
      );
      return { cycle, ...withFixedReserves(cash, outflows, reservedCents) };
    });
  }

  pay(key: OccurrenceKey, paidOn: string, today: string) {
    return this.session.transaction(async (db) => {
      await schedule(db, today);
      const item = await check(db, key, 'pending');
      await post(db, item, paidOn, today, 'manual');
      return get(db, item.id);
    });
  }
  undo(key: OccurrenceKey) {
    return this.session.transaction(async (db) => {
      const item = await check(db, key, 'paid');
      await reverse(db, item);
      return get(db, item.id);
    });
  }
  correct(key: OccurrenceKey, paidOn: string, amountCents: number, today: string) {
    return this.session.transaction(async (db) => {
      const item = await check(db, key, 'paid');
      requirePositiveCents(amountCents);
      if (item.paidOn === paidOn && item.amountCents === amountCents)
        throw new Error('Nenhuma alteração no pagamento.');
      await reverse(db, item);
      await db.runAsync(
        'UPDATE fixed_expense_occurrences SET amount_cents=?,adjusted=1 WHERE id=?',
        amountCents,
        item.id,
      );
      await post(db, { ...item, amountCents }, paidOn, today, 'correction');
      return get(db, item.id);
    });
  }
  cancel(key: OccurrenceKey) {
    return this.session.transaction(async (db) => {
      const item = await check(db, key, 'pending');
      await db.runAsync(
        "UPDATE fixed_expense_occurrences SET state='cancelled',warning=NULL,version=version+1 WHERE id=?",
        item.id,
      );
      return get(db, item.id);
    });
  }
  adjust(key: OccurrenceKey, amountCents: number, dueDate: string, today: string) {
    return this.session.transaction(async (db) => {
      await schedule(db, today);
      const item = await check(db, key, 'pending');
      requirePositiveCents(amountCents);
      if (parseFinancialDate(dueDate).slice(0, 7) !== item.month)
        throw new Error('Mantenha a data no mês da cobrança.');
      const rules = await readRules(db);
      const cycle = resolveFinancialCycle(dueDate, rules);
      if (cycle.start > today) throw new Error('O ciclo de destino ainda não começou.');
      if (item.dueDate === dueDate && item.amountCents === amountCents) return item;
      await db.runAsync(
        `UPDATE fixed_expense_occurrences SET amount_cents=?,due_date=?,cycle_start=?,
        adjusted=1,warning=NULL,version=version+1 WHERE id=?`,
        amountCents,
        dueDate,
        cycle.start,
        item.id,
      );
      return get(db, item.id);
    });
  }
}
