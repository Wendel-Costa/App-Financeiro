import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { readAutomations } from '../../settings/infrastructure/financial-settings-repository';
import { parseFinancialDate } from '../../../core/dates/dates';
import {
  planFixedExpenseCharges,
  sameFixedExpense,
  validateFixedExpense,
  validateFixedExpenseState,
  type FixedExpenseCharge,
  type FixedExpenseInput,
  type FixedExpenseRevision,
  type FixedExpenseState,
} from '../domain/fixed-expense';

type Row = {
  id: number;
  fixed_expense_id: string;
  effective_from: string;
  name: string;
  amount_cents: number;
  category_id: string;
  payment_method: FixedExpenseInput['paymentMethod'];
  account_id: string | null;
  card_id: string | null;
  billing_day: number;
  start_date: string;
  end_date: string | null;
  notes: string;
  auto_pay: number;
  state: FixedExpenseState;
  created_at: string;
  recorded_at: string;
};

function toRevision(row: Row): FixedExpenseRevision {
  const input = validateFixedExpense({
    name: row.name,
    amountCents: row.amount_cents,
    categoryId: row.category_id,
    paymentMethod: row.payment_method,
    accountId: row.account_id,
    cardId: row.card_id,
    billingDay: row.billing_day,
    startDate: row.start_date,
    endDate: row.end_date,
    notes: row.notes,
    autoPay: row.auto_pay === 1,
  });
  validateFixedExpenseState(row.state);
  return {
    ...input,
    id: row.fixed_expense_id,
    revisionId: row.id,
    effectiveFrom: parseFinancialDate(row.effective_from),
    state: row.state,
    createdAt: row.created_at,
    recordedAt: row.recorded_at,
  };
}

async function readCurrent(db: DatabaseReader, id: string): Promise<FixedExpenseRevision> {
  const row = await db.getFirstAsync<Row>(
    'SELECT * FROM current_fixed_expenses WHERE fixed_expense_id=?',
    id,
  );
  if (!row) throw new Error('Gasto fixo não encontrado.');
  return toRevision(row);
}

const HISTORY_SELECT = `SELECT r.*, f.created_at FROM fixed_expense_revisions r
  JOIN fixed_expenses f ON f.id=r.fixed_expense_id`;

/** Includes inactive, archived and deleted histories for reconstruction of past periods.
 * Call with the current transaction executor when planning persistent occurrences.
 */
export async function readFixedExpenseHistories(
  db: DatabaseReader,
): Promise<FixedExpenseRevision[][]> {
  const rows = await db.getAllAsync<Row>(`${HISTORY_SELECT} ORDER BY r.fixed_expense_id,r.id`);
  const byId = new Map<string, FixedExpenseRevision[]>();
  for (const row of rows) {
    const revision = toRevision(row);
    const history = byId.get(revision.id);
    if (history) history.push(revision);
    else byId.set(revision.id, [revision]);
  }
  return [...byId.values()];
}

async function checkReferences(
  db: DatabaseReader,
  input: FixedExpenseInput,
  previous?: FixedExpenseInput,
): Promise<void> {
  for (const ref of [
    {
      table: 'categories',
      id: input.categoryId,
      previousId: previous?.categoryId,
      label: 'uma categoria ativa',
    },
    {
      table: 'accounts',
      id: input.accountId,
      previousId: previous?.accountId,
      label: 'uma conta ativa',
    },
    {
      table: 'credit_cards',
      id: input.cardId,
      previousId: previous?.cardId,
      label: 'um cartão ativo',
    },
  ] as const) {
    if (ref.id === null) continue;
    const row = await db.getFirstAsync<{ archived: number }>(
      `SELECT archived FROM ${ref.table} WHERE id=?`,
      ref.id,
    );
    if (!row || (row.archived !== 0 && ref.id !== ref.previousId))
      throw new Error(`Selecione ${ref.label}.`);
  }
}

async function appendRevision(
  db: TransactionConnection,
  id: string,
  input: FixedExpenseInput,
  state: FixedExpenseState,
  effectiveFrom: string,
  recordedAt: string,
): Promise<FixedExpenseRevision> {
  await db.runAsync(
    `INSERT INTO fixed_expense_revisions
      (fixed_expense_id,effective_from,name,amount_cents,category_id,payment_method,account_id,card_id,billing_day,start_date,end_date,notes,auto_pay,state,recorded_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    effectiveFrom,
    input.name,
    input.amountCents,
    input.categoryId,
    input.paymentMethod,
    input.accountId,
    input.cardId,
    input.billingDay,
    input.startDate,
    input.endDate,
    input.notes,
    Number(input.autoPay),
    state,
    recordedAt,
  );
  return readCurrent(db, id);
}

function requireEditable(
  previous: FixedExpenseRevision,
  expectedRevisionId: number,
  today: string,
): void {
  if (previous.state === 'deleted') throw new Error('Gasto fixo excluído.');
  if (previous.revisionId !== expectedRevisionId)
    throw new Error('O gasto fixo foi alterado. Atualize os dados antes de salvar.');
  if (today < previous.effectiveFrom)
    throw new Error('A data do dispositivo é anterior à última alteração.');
}

// Old backups have only the global gate. An explicit choice from C39 starts
// on the day it was made and must never settle earlier open bills.
async function startIndividual(db: TransactionConnection, id: string, date: string) {
  await db.runAsync(
    'INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',
    'fixed_auto_since:' + id,
    date,
    new Date().toISOString(),
  );
}
async function enabledFor(db: DatabaseReader, item: FixedExpenseRevision) {
  if (!item.autoPay) return false;
  const explicit = await db.getFirstAsync(
    'SELECT key FROM settings WHERE key=?',
    'fixed_auto_since:' + item.id,
  );
  return !!explicit || (await readAutomations(db)).autoPayFixedExpenses;
}
export class FixedExpenseRepository {
  constructor(private readonly session: DatabaseSession) {}

  list(includeArchived = false): Promise<FixedExpenseRevision[]> {
    return this.session.read(async (db) =>
      (
        await db.getAllAsync<Row>(
          `SELECT * FROM current_fixed_expenses
          WHERE state ${includeArchived ? "<>'deleted'" : "IN ('active','inactive')"}
          ORDER BY CASE state WHEN 'active' THEN 0 WHEN 'inactive' THEN 1 ELSE 2 END,
            name COLLATE NOCASE, fixed_expense_id`,
        )
      ).map(toRevision),
    );
  }

  get(id: string): Promise<FixedExpenseRevision> {
    return this.session.read(async (db) => {
      const item = await readCurrent(db, id);
      if (item.autoPay && !(await enabledFor(db, item))) return { ...item, autoPay: false };
      return item;
    });
  }

  history(id: string): Promise<FixedExpenseRevision[]> {
    return this.session.read(async (db) => {
      await readCurrent(db, id);
      return (
        await db.getAllAsync<Row>(`${HISTORY_SELECT} WHERE r.fixed_expense_id=? ORDER BY r.id`, id)
      ).map(toRevision);
    });
  }

  create(
    input: FixedExpenseInput,
    today: string,
    state: 'active' | 'inactive' = 'active',
  ): Promise<FixedExpenseRevision> {
    return this.session.transaction(async (db) => {
      const value = validateFixedExpense(input);
      const date = parseFinancialDate(today);
      if (state !== 'active' && state !== 'inactive') throw new Error('Situação inicial inválida.');
      await checkReferences(db, value);
      const generated = await db.getFirstAsync<{ id: string }>(
        `SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id`,
      );
      if (!generated) throw new Error('Identificador indisponível.');
      const now = new Date().toISOString();
      await db.runAsync(
        'INSERT INTO fixed_expenses(id,created_at) VALUES (?,?)',
        generated.id,
        now,
      );
      if (value.autoPay) await startIndividual(db, generated.id, date);
      return appendRevision(
        db,
        generated.id,
        value,
        state,
        value.startDate < date ? value.startDate : date,
        now,
      );
    });
  }

  edit(
    id: string,
    input: FixedExpenseInput,
    today: string,
    expectedRevisionId: number,
    state?: Exclude<FixedExpenseState, 'deleted'>,
  ): Promise<FixedExpenseRevision> {
    return this.session.transaction(async (db) => {
      const previous = await readCurrent(db, id);
      const date = parseFinancialDate(today);
      requireEditable(previous, expectedRevisionId, date);
      const value = validateFixedExpense(input);
      const nextState = state ?? previous.state;
      validateFixedExpenseState(nextState);
      if (nextState === 'deleted') throw new Error('Use a ação de exclusão da recorrência.');
      if (value.autoPay && !(await enabledFor(db, previous))) await startIndividual(db, id, date);
      if (nextState === previous.state && sameFixedExpense(previous, value)) return previous;
      await checkReferences(
        db,
        value,
        nextState === 'active' && previous.state !== 'active' ? undefined : previous,
      );
      return appendRevision(db, id, value, nextState, date, new Date().toISOString());
    });
  }

  /** Deletion is terminal and logical; historical revisions remain available. */
  setState(
    id: string,
    state: FixedExpenseState,
    today: string,
    expectedRevisionId: number,
  ): Promise<FixedExpenseRevision> {
    return this.session.transaction(async (db) => {
      const previous = await readCurrent(db, id);
      const date = parseFinancialDate(today);
      requireEditable(previous, expectedRevisionId, date);
      validateFixedExpenseState(state);
      if (previous.state === state) return previous;
      if (state === 'active') await checkReferences(db, previous);
      return appendRevision(db, id, previous, state, date, new Date().toISOString());
    });
  }

  /** Pure preview; it does not pay anything or create a persistent occurrence. */
  preview(start: string, endExclusive: string): Promise<FixedExpenseCharge[]> {
    return this.session.read(async (db) => {
      const first = parseFinancialDate(start);
      const end = parseFinancialDate(endExclusive);
      if (first >= end) throw new Error('Intervalo de cobranças inválido.');
      const histories = await readFixedExpenseHistories(db);
      return histories
        .flatMap((history) => planFixedExpenseCharges(history, first, end))
        .sort(
          (a, b) =>
            a.dueDate.localeCompare(b.dueDate) || a.fixedExpenseId.localeCompare(b.fixedExpenseId),
        );
    });
  }
}
