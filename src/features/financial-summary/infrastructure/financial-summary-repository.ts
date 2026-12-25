import type { DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { readCashDetails } from '../../../core/money/cash-position';
import { readCards } from '../../credit-cards/infrastructure/credit-card-repository';
import { readCreditLimits } from '../../credit-cards/infrastructure/credit-limit-repository';
import { resolveFinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { readCycleOccurrences } from '../../fixed-expenses/infrastructure/fixed-occurrence-repository';
import { readGoals } from '../../investments/infrastructure/goal-repository';
import { readPortfolio } from '../../investments/infrastructure/investment-repository';
import { readSalaryRules } from '../../settings/infrastructure/financial-settings-repository';
import { calculateFinancialSummary, type FinancialSummary } from '../domain/financial-summary';

export class FinancialSummaryRepository {
  constructor(private readonly session: DatabaseSession) {}

  /** Cash transport for an elapsed or open cycle, recomputed from corrected movements.
   * Historical balances are not a versioned audit; no future cash is assumed. */
  cycleCash(selectedDate: string, today: string) {
    return this.session.read(async (db) => {
      const selected = parseFinancialDate(selectedDate);
      const date = parseFinancialDate(today);
      const rules = await readRules(db);
      if (!rules.length) return null;
      const cycle = resolveFinancialCycle(selected, rules);
      if (cycle.start > date)
        throw new RangeError('O ciclo futuro ainda não possui saldo realizado.');
      const through = cycle.endInclusive < date ? cycle.endInclusive : date;
      const cash = await readCashDetails(db, through, cycle.start);
      if (!cash.carryover) throw new Error('Transporte de saldo do ciclo indisponível.');
      return {
        cycle,
        through,
        closed: cycle.endExclusive <= date,
        opening: cash.opening,
        carryover: cash.carryover,
      };
    });
  }

  /** Current state, not an audit of historical revisions. Reconciliation belongs to C31.
   * All queries share one queued read; never invoke another session within it. */
  snapshot(today: string): Promise<FinancialSummary | null> {
    return this.session.read(async (db) => {
      const date = parseFinancialDate(today);
      const rules = await readRules(db);
      if (!rules.length) return null;
      const cycle = resolveFinancialCycle(date, rules);
      const cash = await readCashDetails(db, date, cycle.start);
      const fixedOccurrences = await readCycleOccurrences(db, cycle.start);
      const cards = await readCards(db, true);
      const limits = await readCreditLimits(db, null, date);
      const portfolio = await readPortfolio(db, date, true);
      const goals = await readGoals(db);
      const salaryRules = await readSalaryRules(db);
      const occupied = await db.getAllAsync<{ salary_month: string }>(
        'SELECT salary_month FROM income WHERE salary_month IS NOT NULL',
      );
      return calculateFinancialSummary({
        today: date,
        cycle,
        cash,
        fixedOccurrences,
        cards,
        limits,
        portfolio,
        allocations: portfolio.allocations,
        goals,
        salaryRules,
        occupiedSalaryMonths: occupied.map((row) => row.salary_month),
      });
    });
  }
}
