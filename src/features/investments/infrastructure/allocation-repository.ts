import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { readExpense } from '../../expenses/infrastructure/expense-repository';
import {
  validateAllocationSet,
  type AllocationEditorData,
  type AllocationInput,
  type InvestmentAllocation,
} from '../domain/investment-allocation';

type Row = {
  id: number;
  contribution_id: string;
  goal_id: string;
  amount_cents: number;
  version: number;
};
function convert(row: Row): InvestmentAllocation {
  return {
    id: row.id,
    contributionId: row.contribution_id,
    goalId: row.goal_id,
    amountCents: row.amount_cents,
    version: row.version,
  };
}

/** Current organizational links, never historical financial movements. */
export async function readCurrentAllocations(db: DatabaseReader, today: string) {
  const rows = await db.getAllAsync<Row>(
    `SELECT a.id,a.contribution_id,a.goal_id,a.amount_cents,a.version
    FROM investment_allocations a JOIN expenses e ON e.id=a.contribution_id
    JOIN investment_goals g ON g.id=a.goal_id
    WHERE a.amount_cents>0 AND e.kind='investment' AND e.cancelled=0 AND e.date<=? AND g.state='active'
    ORDER BY a.id`,
    parseFinancialDate(today),
  );
  return rows.map(convert);
}

async function readEditor(
  db: DatabaseReader,
  id: string,
  today: string,
): Promise<AllocationEditorData> {
  const date = parseFinancialDate(today);
  const expense = await readExpense(db, id);
  if (expense.kind !== 'investment' || expense.cancelled || expense.date > date)
    throw new Error('Aporte indisponível para alocação.');
  const capacity = await db.getFirstAsync<{ remaining_cents: number }>(
    'SELECT remaining_cents FROM investment_allocation_capacity WHERE contribution_id=?',
    id,
  );
  if (!capacity) throw new Error('Capital indisponível.');
  const goals = await db.getAllAsync<{
    id: string;
    name: string;
    targetCents: number;
    version: number;
  }>(
    "SELECT id,name,target_cents AS targetCents,version FROM investment_goals WHERE state='active' ORDER BY due_date IS NULL,due_date,name COLLATE NOCASE,id",
  );
  const allocations = (
    await db.getAllAsync<Row>(
      'SELECT id,contribution_id,goal_id,amount_cents,version FROM investment_allocations WHERE contribution_id=? ORDER BY id',
      id,
    )
  ).map(convert);
  // Compare both materialized link versions (including released links) and current principal/goal versions.
  const token = JSON.stringify([
    expense.updatedAt,
    capacity.remaining_cents,
    goals.map((g) => [g.id, g.version]),
    allocations.map((a) => [a.id, a.version]),
  ]);
  return {
    contributionId: id,
    name: expense.name,
    date: expense.date,
    capacityCents: capacity.remaining_cents,
    goals,
    allocations,
    token,
  };
}

export class AllocationRepository {
  constructor(private readonly session: DatabaseSession) {}
  editor(id: string, today: string) {
    return this.session.read((db) => readEditor(db, id, today));
  }
  replace(id: string, today: string, expectedToken: string, entries: readonly AllocationInput[]) {
    return this.session.transaction(async (db) => {
      const data = await readEditor(db, id, today);
      if (data.token !== expectedToken)
        throw new Error('As alocações ou o capital foram alterados. Atualize os dados.');
      validateAllocationSet(
        entries,
        data.capacityCents,
        data.goals.map((g) => g.id),
      );
      const desired = new Map(entries.map((entry) => [entry.goalId, entry.amountCents]));
      const old = new Map(data.allocations.map((item) => [item.goalId, item]));
      const now = new Date().toISOString();
      // Release first, then increase: no intermediate state exceeds principal.
      for (const existing of data.allocations) {
        const amount = desired.get(existing.goalId) ?? 0;
        if (amount < existing.amountCents)
          await db.runAsync(
            'UPDATE investment_allocations SET amount_cents=?,version=version+1,updated_at=? WHERE id=?',
            amount,
            now,
            existing.id,
          );
      }
      for (const [goalId, amount] of desired) {
        const existing = old.get(goalId);
        if (amount <= (existing?.amountCents ?? 0)) continue;
        if (existing)
          await db.runAsync(
            'UPDATE investment_allocations SET amount_cents=?,version=version+1,updated_at=? WHERE id=?',
            amount,
            now,
            existing.id,
          );
        else
          await db.runAsync(
            'INSERT INTO investment_allocations(contribution_id,goal_id,amount_cents,created_at,updated_at) VALUES (?,?,?,?,?)',
            id,
            goalId,
            amount,
            now,
            now,
          );
      }
      return readEditor(db, id, today);
    });
  }
}
