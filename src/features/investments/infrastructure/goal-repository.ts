import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import {
  validateGoal,
  type GoalInput,
  type GoalState,
  type InvestmentGoal,
} from '../domain/investment-goal';

type GoalRow = {
  id: string;
  name: string;
  target_cents: number;
  due_date: string | null;
  notes: string;
  state: GoalState;
  version: number;
  created_at: string;
  updated_at: string;
};
const SELECT =
  'SELECT id,name,target_cents,due_date,notes,state,version,created_at,updated_at FROM investment_goals';
function toGoal(row: GoalRow): InvestmentGoal {
  return {
    id: row.id,
    name: row.name,
    targetCents: row.target_cents,
    dueDate: row.due_date,
    notes: row.notes,
    state: row.state,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
async function getGoal(db: DatabaseReader, id: string): Promise<InvestmentGoal> {
  const row = await db.getFirstAsync<GoalRow>(SELECT + ' WHERE id=?', id);
  if (!row) throw new Error('Meta não encontrada.');
  return toGoal(row);
}
async function checkGoal(db: DatabaseReader, id: string, version: number) {
  const goal = await getGoal(db, id);
  if (goal.state === 'deleted') throw new Error('Meta excluída.');
  if (goal.version !== version)
    throw new Error('A meta foi alterada. Atualize os dados antes de continuar.');
  return goal;
}
export async function readGoals(db: DatabaseReader): Promise<InvestmentGoal[]> {
  return (
    await db.getAllAsync<GoalRow>(
      SELECT +
        " WHERE state<>'deleted' ORDER BY state='archived',due_date IS NULL,due_date,name COLLATE NOCASE,id",
    )
  ).map(toGoal);
}
export class GoalRepository {
  constructor(private readonly session: DatabaseSession) {}

  list(): Promise<InvestmentGoal[]> {
    return this.session.read(readGoals);
  }

  get(id: string): Promise<InvestmentGoal> {
    return this.session.read(async (db) => {
      const goal = await getGoal(db, id);
      if (goal.state === 'deleted') throw new Error('Meta excluída.');
      return goal;
    });
  }

  create(input: GoalInput): Promise<InvestmentGoal> {
    return this.session.transaction(async (db) => {
      const value = validateGoal(input);
      const generated = await db.getFirstAsync<{ id: string }>(
        "SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id",
      );
      if (!generated) throw new Error('Identificador indisponível.');
      const now = new Date().toISOString();
      await db.runAsync(
        'INSERT INTO investment_goals(id,name,target_cents,due_date,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
        generated.id,
        value.name,
        value.targetCents,
        value.dueDate,
        value.notes,
        now,
        now,
      );
      return getGoal(db, generated.id);
    });
  }

  edit(id: string, version: number, input: GoalInput): Promise<InvestmentGoal> {
    return this.session.transaction(async (db) => {
      await checkGoal(db, id, version);
      const value = validateGoal(input);
      await db.runAsync(
        'UPDATE investment_goals SET name=?,target_cents=?,due_date=?,notes=?,version=version+1,updated_at=? WHERE id=?',
        value.name,
        value.targetCents,
        value.dueDate,
        value.notes,
        new Date().toISOString(),
        id,
      );
      return getGoal(db, id);
    });
  }

  setState(id: string, version: number, state: GoalState): Promise<InvestmentGoal> {
    return this.session.transaction(async (db) => {
      const old = await checkGoal(db, id, version);
      if (state !== 'active' && state !== 'archived' && state !== 'deleted')
        throw new Error('Situação de meta inválida.');
      if (old.state === state) return old;
      await db.runAsync(
        'UPDATE investment_goals SET state=?,version=version+1,updated_at=? WHERE id=?',
        state,
        new Date().toISOString(),
        id,
      );
      return getGoal(db, id);
    });
  }
}
