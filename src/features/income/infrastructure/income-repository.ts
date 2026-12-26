import { parseFinancialDate } from '../../../core/dates/dates';
import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { readSalaryRules } from '../../settings/infrastructure/financial-settings-repository';
import {
  dueSalaries,
  validateIncome,
  validateOpening,
  type Income,
  type IncomeInput,
  type OpeningBalance,
} from '../domain/income';

type Row = {
  id: string;
  date: string;
  kind: Income['kind'];
  description: string;
  amount_cents: number;
  account_id: string | null;
  salary_month: string | null;
  origin: Income['origin'];
  cancelled: number;
};
const SELECT =
  'SELECT id,date,kind,description,amount_cents,account_id,salary_month,origin,cancelled FROM income';
const convert = (r: Row): Income => ({
  id: r.id,
  date: r.date,
  kind: r.kind,
  description: r.description,
  amountCents: r.amount_cents,
  accountId: r.account_id,
  salaryMonth: r.salary_month,
  origin: r.origin,
  cancelled: r.cancelled === 1,
});

async function opening(db: DatabaseReader): Promise<OpeningBalance | null> {
  const row = await db.getFirstAsync<{ start_date: string; amount_cents: number }>(
    'SELECT start_date, amount_cents FROM opening_balance WHERE id = 1',
  );
  return row ? { startDate: row.start_date, amountCents: row.amount_cents } : null;
}
async function getIncome(db: DatabaseReader, id: string): Promise<Income> {
  const row = await db.getFirstAsync<Row>(`${SELECT} WHERE id = ?`, id);
  if (!row) throw new Error('Entrada não encontrada.');
  return convert(row);
}
async function checkAccount(
  db: DatabaseReader,
  id: string | null,
  previous?: string | null,
): Promise<void> {
  if (!id || id === previous) return;
  const account = await db.getFirstAsync<{ archived: number }>(
    'SELECT archived FROM accounts WHERE id = ?',
    id,
  );
  if (!account || account.archived) throw new Error('Selecione uma conta ativa.');
}
async function insert(
  db: TransactionConnection,
  input: IncomeInput,
  origin: Income['origin'],
  month: string | null,
): Promise<Income> {
  const generated = await db.getFirstAsync<{ id: string }>(
    `SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id`,
  );
  if (!generated) throw new Error('Identificador indisponível.');
  const now = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO income (id,date,kind,description,amount_cents,account_id,salary_month,origin,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    generated.id,
    input.date,
    input.kind,
    input.description,
    input.amountCents,
    input.accountId,
    month,
    origin,
    now,
    now,
  );
  return getIncome(db, generated.id);
}
export class IncomeRepository {
  constructor(private readonly session: DatabaseSession) {}
  opening(): Promise<OpeningBalance | null> {
    return this.session.read(opening);
  }
  async saveOpening(input: OpeningBalance, today: string): Promise<OpeningBalance> {
    validateOpening(input, today);
    return this.session.transaction(async (db) => {
      const existing = await opening(db);
      if (existing && existing.startDate !== input.startDate)
        throw new Error('A data de início já foi definida.');
      await db.runAsync(
        'INSERT INTO opening_balance (id,start_date,amount_cents,updated_at) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET amount_cents=excluded.amount_cents,updated_at=excluded.updated_at',
        input.startDate,
        input.amountCents,
        new Date().toISOString(),
      );
      return input;
    });
  }
  list(includeCancelled = false): Promise<Income[]> {
    return this.session.read(async (db) =>
      (
        await db.getAllAsync<Row>(
          `${SELECT} ${includeCancelled ? '' : 'WHERE cancelled = 0'} ORDER BY date DESC, id`,
        )
      ).map(convert),
    );
  }
  async create(input: IncomeInput, today: string): Promise<Income> {
    const value = validateIncome(input, today);
    return this.session.transaction(async (db) => {
      await checkAccount(db, value.accountId);
      const month = value.kind === 'salary' ? value.date.slice(0, 7) : null;
      if (month) {
        const prior = await db.getFirstAsync<Row>(`${SELECT} WHERE salary_month = ?`, month);
        if (prior && !prior.cancelled)
          throw new Error('Já existe salário nesta competência. Edite a entrada existente.');
        if (prior) {
          await db.runAsync(
            "UPDATE income SET date=?,description=?,amount_cents=?,account_id=?,cancelled=0,origin='manual',updated_at=? WHERE id=?",
            value.date,
            value.description,
            value.amountCents,
            value.accountId,
            new Date().toISOString(),
            prior.id,
          );
          return getIncome(db, prior.id);
        }
      }
      return insert(db, value, 'manual', month);
    });
  }
  async edit(id: string, input: IncomeInput, today: string): Promise<Income> {
    const value = validateIncome(input, today);
    return this.session.transaction(async (db) => {
      const old = await getIncome(db, id);
      if (old.cancelled || old.kind !== value.kind)
        throw new Error('Não é possível alterar o tipo ou editar uma entrada excluída.');
      await checkAccount(db, value.accountId, old.accountId);
      // Salary keeps its original competence even if actual receipt date is corrected.
      await db.runAsync(
        'UPDATE income SET date=?,description=?,amount_cents=?,account_id=?,updated_at=? WHERE id=?',
        value.date,
        value.description,
        value.amountCents,
        value.accountId,
        new Date().toISOString(),
        id,
      );
      return getIncome(db, id);
    });
  }
  cancel(id: string): Promise<void> {
    return this.session.transaction(async (db) => {
      await getIncome(db, id);
      await db.runAsync(
        'UPDATE income SET cancelled=1,updated_at=? WHERE id=?',
        new Date().toISOString(),
        id,
      );
    });
  }
  reconcileSalary(today: string): Promise<number> {
    return this.session.transaction((db) => reconcileSalaryEntries(db, today));
  }
}

/** Transaction-scoped implementation shared with the central automation service. */
export async function reconcileSalaryEntries(db: TransactionConnection, today: string) {
  parseFinancialDate(today);
  // Enable an old manual rule from today onward, preserving its past and any
  // already occupied or cancelled salary months.
  const previous = await readSalaryRules(db);
  const active = [...previous].reverse().find((rule) => rule.effectiveFrom <= today);
  if (active && !active.autoGenerate) {
    await db.runAsync(
      `INSERT INTO salary_settings(effective_from,amount_cents,receipt_day,auto_generate,account_id) VALUES(?,?,?,1,?)
    ON CONFLICT(effective_from) DO UPDATE SET auto_generate=1`,
      today,
      active.amountCents,
      active.receiptDay,
      active.accountId ?? null,
    );
  }
  await db.runAsync(
    'UPDATE salary_settings SET auto_generate=1 WHERE effective_from>? AND auto_generate=0',
    today,
  );
  const initial = await opening(db);
  if (!initial) return 0;
  const rules = await readSalaryRules(db);
  const existing = new Set(
    (
      await db.getAllAsync<{ salary_month: string }>(
        'SELECT salary_month FROM income WHERE salary_month IS NOT NULL',
      )
    ).map((row) => row.salary_month),
  );
  let created = 0;
  for (const { month, date, rule } of dueSalaries(rules, initial.startDate, today)) {
    if (existing.has(month)) continue;
    await insert(
      db,
      {
        date,
        kind: 'salary',
        description: 'Salário',
        amountCents: rule.amountCents,
        accountId: rule.accountId ?? null,
      },
      'automatic',
      month,
    );
    created += 1;
  }
  return created;
}
