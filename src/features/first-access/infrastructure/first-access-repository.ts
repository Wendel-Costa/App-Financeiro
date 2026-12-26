import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';

const COMPLETED_KEY = 'first_access_completed';

// The migration's built-in categories alone do not constitute user data.
const SEEDS = ['Alimentação', 'Transporte', 'Saúde', 'Lazer', 'Compras'];
const USER_TABLES = [
  'settings',
  'financial_cycle_rules',
  'salary_settings',
  'opening_balance',
  'accounts',
  'income',
  'expenses',
  'credit_cards',
  'credit_invoices',
  'invoice_payments',
  'expense_templates',
  'fixed_expenses',
  'fixed_expense_revisions',
  'fixed_expense_occurrences',
  'investment_redemptions',
  'investment_goals',
  'investment_allocations',
] as const;

async function isPristine(db: DatabaseReader): Promise<boolean> {
  // Identifiers are static, never derived from user input.
  const conditions = USER_TABLES.map((table) => `EXISTS(SELECT 1 FROM "${table}")`).join(' OR ');
  if (await db.getFirstAsync(`SELECT 1 AS found WHERE ${conditions}`)) return false;
  const categories = await db.getAllAsync<{
    id: string;
    name: string;
    name_key: string;
    archived: number;
  }>('SELECT id,name,name_key,archived FROM categories ORDER BY id');
  return (
    categories.length === SEEDS.length &&
    categories.every((row, index) => {
      const name = SEEDS[index]!;
      return (
        row.id === `00000000-0000-4000-8000-00000000000${index + 1}` &&
        row.name === name &&
        row.name_key === name.toLowerCase() &&
        row.archived === 0
      );
    })
  );
}

export class FirstAccessRepository {
  constructor(private readonly session: DatabaseSession) {}
  needsWelcome(): Promise<boolean> {
    return this.session.readSnapshot(isPristine);
  }

  /** Persist only the user's explicit choice; no financial settings or amounts
   * are inferred. A previously completed/restored database remains unchanged. */
  complete(): Promise<void> {
    return this.session.transaction(async (db) => {
      if (!(await isPristine(db))) return;
      await db.runAsync(
        'INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)',
        COMPLETED_KEY,
        '1',
        new Date().toISOString(),
      );
    });
  }
}
