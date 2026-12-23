import { readCard } from '../../credit-cards/infrastructure/credit-card-repository';
import { assertAvailableCredit } from '../../credit-cards/domain/credit-limit';
import {
  assignInvoice,
  assertInvoiceUnpaid,
  usedCredit,
} from '../../credit-invoices/infrastructure/credit-invoice-repository';
import {
  expenseFromTemplate,
  type QuickDraft,
} from '../../expense-templates/domain/expense-template';
import { readTemplate } from '../../expense-templates/infrastructure/expense-template-repository';
import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { sumCents } from '../../../core/money/money';
import {
  resolveFinancialCycle,
  type FinancialCycle,
} from '../../financial-cycles/domain/financial-cycle';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import {
  assertManualExpense,
  canEditExpense,
  validateExpense,
  type Expense,
  type ExpenseInput,
} from '../domain/expense';

type Row = {
  id: string;
  date: string;
  name: string;
  category_id: string;
  payment_method: Expense['paymentMethod'];
  amount_cents: number;
  account_id: string | null;
  invoice_id: string | null;
  card_id: string | null;
  description: string;
  kind: Expense['kind'];
  origin: Expense['origin'];
  cancelled: number;
  created_at: string;
  updated_at: string;
};
const SELECT =
  'SELECT e.*,i.card_id FROM expenses e LEFT JOIN credit_invoices i ON i.id=e.invoice_id';
const convert = (row: Row): Expense => ({
  id: row.id,
  date: row.date,
  name: row.name,
  categoryId: row.category_id,
  paymentMethod: row.payment_method,
  amountCents: row.amount_cents,
  accountId: row.account_id,
  ...(row.invoice_id && row.card_id ? { invoiceId: row.invoice_id, cardId: row.card_id } : {}),
  description: row.description,
  kind: row.kind,
  origin: row.origin,
  cancelled: row.cancelled === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
async function get(db: DatabaseReader, id: string): Promise<Expense> {
  const row = await db.getFirstAsync<Row>(`${SELECT} WHERE e.id = ?`, id);
  if (!row) throw new Error('Gasto não encontrado.');
  return convert(row);
}
async function validateReferences(
  db: DatabaseReader,
  value: ExpenseInput,
  old?: Expense,
): Promise<void> {
  if (value.categoryId !== old?.categoryId) {
    const category = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM categories WHERE id = ?',
      value.categoryId,
    );
    if (!category || category.archived) throw new Error('Selecione uma categoria ativa.');
  }
  if (value.accountId && value.accountId !== old?.accountId) {
    const account = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM accounts WHERE id = ?',
      value.accountId,
    );
    if (!account || account.archived) throw new Error('Selecione uma conta ativa.');
  }
  const rules = await readRules(db);
  if (!rules.length) throw new Error('Configure o ciclo financeiro antes de registrar gastos.');
  resolveFinancialCycle(value.date, rules);
}
function assertEditable(value: Expense): void {
  if (!canEditExpense(value)) throw new Error('Gasto indisponível para edição manual.');
  if (value.kind !== 'expense') throw new Error('Investimentos exigem integração com aportes.');
}
async function prepareExpense(
  db: TransactionConnection,
  input: ExpenseInput,
  old?: Expense,
): Promise<{ value: ExpenseInput; invoiceId: string | null }> {
  if (old?.invoiceId) await assertInvoiceUnpaid(db, old.invoiceId);
  if (input.paymentMethod !== 'credit') {
    assertManualExpense(input);
    await validateReferences(db, input, old);
    return { value: input, invoiceId: null };
  }
  if (input.kind !== 'expense' || !input.cardId) throw new Error('Compra no crédito inválida.');
  const card = await readCard(db, input.cardId);
  if (card.archived) throw new Error('Selecione um cartão ativo.');
  for (const accountId of [card.accountId, card.paymentAccountId]) {
    const account = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM accounts WHERE id=?',
      accountId,
    );
    if (!account || account.archived) throw new Error('As contas do cartão devem estar ativas.');
  }
  const value = { ...input, accountId: old?.cardId === card.id ? old.accountId : card.accountId };
  await validateReferences(db, value, old);
  assertAvailableCredit(
    card.limitCents,
    await usedCredit(db, card.id, old?.id ?? null),
    value.amountCents,
  );
  const invoice = await assignInvoice(db, card, value.date);
  return { value, invoiceId: invoice.id };
}
async function insertExpense(
  db: TransactionConnection,
  input: ExpenseInput,
  origin:
    'manual' | 'template' | { occurrenceId: number; action: 'manual' | 'automatic' | 'correction' },
): Promise<Expense> {
  const { value, invoiceId } = await prepareExpense(db, input);
  const generated = await db.getFirstAsync<{ id: string }>(
    `SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id`,
  );
  if (!generated) throw new Error('Identificador indisponível.');
  const now = new Date().toISOString();
  await db.runAsync(
    typeof origin === 'string'
      ? 'INSERT INTO expenses (id,date,name,category_id,payment_method,amount_cents,account_id,description,kind,origin,created_at,updated_at,invoice_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
      : 'INSERT INTO expenses (id,date,name,category_id,payment_method,amount_cents,account_id,description,kind,origin,created_at,updated_at,invoice_id,fixed_occurrence_id,fixed_action) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    generated.id,
    value.date,
    value.name,
    value.categoryId,
    value.paymentMethod,
    value.amountCents,
    value.accountId,
    value.description,
    value.kind,
    typeof origin === 'string' ? origin : 'fixed',
    now,
    now,
    invoiceId,
    ...(typeof origin === 'string' ? [] : [origin.occurrenceId, origin.action]),
  );
  return get(db, generated.id);
}
export function insertFixedExpense(
  db: TransactionConnection,
  input: ExpenseInput,
  today: string,
  occurrenceId: number,
  action: 'manual' | 'automatic' | 'correction',
): Promise<Expense> {
  return insertExpense(db, validateExpense(input, today), { occurrenceId, action });
}
export class ExpenseRepository {
  constructor(private readonly session: DatabaseSession) {}
  get(id: string): Promise<Expense> {
    return this.session.read((db) => get(db, id));
  }
  list(): Promise<Expense[]> {
    return this.session.read(async (db) =>
      (
        await db.getAllAsync<Row>(
          `${SELECT} WHERE cancelled = 0 ORDER BY e.date DESC, e.created_at DESC, e.id`,
        )
      ).map(convert),
    );
  }
  listForCycle(
    date: string,
  ): Promise<{ cycle: FinancialCycle; expenses: Expense[]; totalCents: number }> {
    return this.session.read(async (db) => {
      const cycle = resolveFinancialCycle(date, await readRules(db));
      const expenses = (
        await db.getAllAsync<Row>(
          `${SELECT} WHERE cancelled = 0 AND e.payment_method <> 'credit' AND date >= ? AND date < ? ORDER BY e.date DESC, e.created_at DESC, e.id`,
          cycle.start,
          cycle.endExclusive,
        )
      ).map(convert);
      return {
        cycle,
        expenses,
        totalCents: sumCents(expenses.map((expense) => expense.amountCents)),
      };
    });
  }
  async create(input: ExpenseInput, today: string): Promise<Expense> {
    const value = validateExpense(input, today);
    return this.session.transaction((db) => insertExpense(db, value, 'manual'));
  }
  createFromTemplate(templateId: string, draft: QuickDraft, today: string): Promise<Expense> {
    return this.session.transaction(async (db) => {
      const template = await readTemplate(db, templateId);
      const value = expenseFromTemplate(template, draft, today);
      return insertExpense(db, value, 'template');
    });
  }
  async edit(id: string, input: ExpenseInput, today: string): Promise<Expense> {
    const validated = validateExpense(input, today);
    return this.session.transaction(async (db) => {
      const old = await get(db, id);
      assertEditable(old);
      const { value, invoiceId } = await prepareExpense(db, validated, old);
      await db.runAsync(
        'UPDATE expenses SET date=?,name=?,category_id=?,payment_method=?,amount_cents=?,account_id=?,description=?,kind=?,updated_at=?,invoice_id=? WHERE id=?',
        value.date,
        value.name,
        value.categoryId,
        value.paymentMethod,
        value.amountCents,
        value.accountId,
        value.description,
        value.kind,
        new Date().toISOString(),
        invoiceId,
        id,
      );
      return get(db, id);
    });
  }
  cancel(id: string): Promise<void> {
    return this.session.transaction(async (db) => {
      const old = await get(db, id);
      if (old.cancelled) return;
      assertEditable(old);
      if (old.invoiceId) await assertInvoiceUnpaid(db, old.invoiceId);
      await db.runAsync(
        'UPDATE expenses SET cancelled=1,updated_at=? WHERE id=?',
        new Date().toISOString(),
        id,
      );
    });
  }
  cycleFor(id: string): Promise<FinancialCycle> {
    return this.session.read(async (db) =>
      resolveFinancialCycle(parseFinancialDate((await get(db, id)).date), await readRules(db)),
    );
  }
}
