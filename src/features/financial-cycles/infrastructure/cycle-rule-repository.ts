import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import {
  createInitialCycleRules,
  resolveFinancialCycle,
  scheduleCycleRuleChange,
  validateCycleRules,
  type FinancialCycle,
  type FinancialCycleRule,
} from '../domain/financial-cycle';

type RuleRow = { start_day: number; effective_from: string | null };

export async function readRules(db: DatabaseReader): Promise<readonly FinancialCycleRule[]> {
  const rows = await db.getAllAsync<RuleRow>(
    'SELECT start_day, effective_from FROM financial_cycle_rules ORDER BY effective_from ASC',
  );
  const rules = rows.map((row) => ({ startDay: row.start_day, effectiveFrom: row.effective_from }));
  if (rules.length > 0) validateCycleRules(rules);
  return rules;
}

export class CycleRuleRepository {
  constructor(private readonly session: DatabaseSession) {}

  list(): Promise<readonly FinancialCycleRule[]> {
    return this.session.read(readRules);
  }

  /** The first configuration is explicit. Reopening never overwrites it. */
  initialize(startDay?: number): Promise<readonly FinancialCycleRule[]> {
    const initial = createInitialCycleRules(startDay);
    return this.session.transaction(async (db) => {
      const rules = await readRules(db);
      if (rules.length > 0) return rules;
      const rule = initial[0];
      if (!rule) throw new Error('Regra inicial indisponível.');
      await db.runAsync(
        'INSERT INTO financial_cycle_rules (start_day, effective_from) VALUES (?, ?)',
        rule.startDay,
        null,
      );
      return initial;
    });
  }

  resolve(date: string): Promise<FinancialCycle> {
    return this.session.read(async (db) => resolveFinancialCycle(date, await readRules(db)));
  }

  scheduleChange(newDay: number, today: string): Promise<readonly FinancialCycleRule[]> {
    return this.session.transaction(async (db) => {
      const current = await readRules(db);
      const updated = scheduleCycleRuleChange(current, newDay, today);
      const pending = current[current.length - 1];
      if (pending?.effectiveFrom && pending.effectiveFrom > today) {
        await db.runAsync(
          'DELETE FROM financial_cycle_rules WHERE effective_from = ?',
          pending.effectiveFrom,
        );
      }
      const retained =
        current.length - (pending?.effectiveFrom && pending.effectiveFrom > today ? 1 : 0);
      if (updated.length > retained) {
        const rule = updated[updated.length - 1];
        if (!rule) throw new Error('Nova regra indisponível.');
        await db.runAsync(
          'INSERT INTO financial_cycle_rules (start_day, effective_from) VALUES (?, ?)',
          rule.startDay,
          rule.effectiveFrom,
        );
      }
      return updated;
    });
  }
}
