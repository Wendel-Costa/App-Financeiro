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
  description: string;
  kind: Expense['kind'];
  origin: Expense['origin'];
  cancelled: number;
  created_at: string;
  updated_at: string;
};
const SELECT =
  'SELECT id,date,name,category_id,payment_method,amount_cents,account_id,description,kind,origin,cancelled,created_at,updated_at FROM expenses';
const convert = (row: Row): Expense => ({
  id: row.id,
  date: row.date,
  name: row.name,
  categoryId: row.category_id,
  paymentMethod: row.payment_method,
  amountCents: row.amount_cents,
  accountId: row.account_id,
  description: row.description,
  kind: row.kind,
  origin: row.origin,
  cancelled: row.cancelled === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
async function get(db: DatabaseReader, id: string): Promise<Expense> {
  const row = await db.getFirstAsync<Row>(`${SELECT} WHERE id = ?`, id);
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
  assertManualExpense(value);
}
async function insertExpense(
  db: TransactionConnection,
  value: ExpenseInput,
  origin: 'manual' | 'template',
): Promise<Expense> {
  await validateReferences(db, value);
  const generated = await db.getFirstAsync<{ id: string }>(
    `SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id`,
  );
  if (!generated) throw new Error('Identificador indisponível.');
  const now = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO expenses (id,date,name,category_id,payment_method,amount_cents,account_id,description,kind,origin,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    generated.id,
    value.date,
    value.name,
    value.categoryId,
    value.paymentMethod,
    value.amountCents,
    value.accountId,
    value.description,
    value.kind,
    origin,
    now,
    now,
  );
  return get(db, generated.id);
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
          `${SELECT} WHERE cancelled = 0 ORDER BY date DESC, created_at DESC, id`,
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
          `${SELECT} WHERE cancelled = 0 AND date >= ? AND date < ? ORDER BY date DESC, created_at DESC, id`,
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
    assertManualExpense(value);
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
    const value = validateExpense(input, today);
    assertManualExpense(value);
    return this.session.transaction(async (db) => {
      const old = await get(db, id);
      assertEditable(old);
      await validateReferences(db, value, old);
      await db.runAsync(
        'UPDATE expenses SET date=?,name=?,category_id=?,payment_method=?,amount_cents=?,account_id=?,description=?,kind=?,updated_at=? WHERE id=?',
        value.date,
        value.name,
        value.categoryId,
        value.paymentMethod,
        value.amountCents,
        value.accountId,
        value.description,
        value.kind,
        new Date().toISOString(),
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
