import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { readCashDetails, type CashDetails } from '../../../core/money/cash-position';
import { requireNonNegativeCents } from '../../../core/money/money';
import { creditOverview } from '../../credit-cards/domain/credit-overview';
import { readInvoiceSummaries } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import { readCards } from '../../credit-cards/infrastructure/credit-card-repository';
import { readCreditLimits } from '../../credit-cards/infrastructure/credit-limit-repository';
import {
  resolveFinancialCycle,
  type FinancialCycle,
} from '../../financial-cycles/domain/financial-cycle';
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
      return (await readSummary(db, date, cycle, cash)).summary;
    });
  }

  /** Dashboard: realized activity for a selected elapsed/open cycle. Current
   * positions are only attached to the open cycle, never to historical dates. */
  dashboard(today: string, selectedDate: string | null = null) {
    return this.session.read(async (db) => {
      const date = parseFinancialDate(today);
      const rules = await readRules(db);
      if (!rules.length) return null;
      const active = resolveFinancialCycle(date, rules);
      const selected = selectedDate ? resolveFinancialCycle(selectedDate, rules) : active;
      if (selected.start > date)
        throw new RangeError('O ciclo futuro ainda não possui saldo realizado.');
      const closed = selected.id !== active.id;
      const through = closed ? selected.endInclusive : date;
      const cash = await readCashDetails(db, through, selected.start);
      if (!cash.carryover) throw new Error('Transporte de saldo do ciclo indisponível.');
      // Consumption only; contributions and invoice settlements are not consumption.
      // Both credit and cash purchases are assigned by purchase date.
      const rows = await db.getAllAsync<{ id: string; name: string; amountCents: number }>(
        `SELECT c.id,c.name,SUM(e.amount_cents) AS amountCents
         FROM expenses e JOIN categories c ON c.id=e.category_id
         WHERE e.cancelled=0 AND e.kind='expense' AND e.date BETWEEN ? AND ?
         GROUP BY c.id,c.name ORDER BY amountCents DESC,c.name,c.id`,
        selected.start,
        through,
      );
      const categories = rows.map((row) => ({
        ...row,
        amountCents: requireNonNegativeCents(row.amountCents),
      }));
      const current = closed ? null : await readSummary(db, date, selected, cash);
      const invoices = current
        ? creditOverview(
            current.cards,
            current.limits,
            await readInvoiceSummaries(db, date),
            rules,
            date,
            null,
          )
        : null;
      return {
        cycle: selected,
        currentCycleStart: active.start,
        today: date,
        through,
        closed,
        flows: cash.cycleFlows,
        carryover: cash.carryover,
        categories,
        current: current?.summary ?? null,
        invoices: invoices
          ? {
              pending: invoices.pending,
              overdueCents: invoices.overdueCents,
              currentCents: invoices.forecast?.currentCents ?? 0,
            }
          : null,
      };
    });
  }
}

async function readSummary(
  db: DatabaseReader,
  date: string,
  cycle: FinancialCycle,
  cash: CashDetails,
) {
  const fixedOccurrences = await readCycleOccurrences(db, cycle.start);
  const cards = await readCards(db, true);
  const limits = await readCreditLimits(db, null, date);
  const portfolio = await readPortfolio(db, date, true);
  const goals = await readGoals(db);
  const salaryRules = await readSalaryRules(db);
  const occupied = await db.getAllAsync<{ salary_month: string }>(
    'SELECT salary_month FROM income WHERE salary_month IS NOT NULL',
  );
  const summary = calculateFinancialSummary({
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
  return { summary, cards, limits };
}

export type DashboardSnapshot = NonNullable<
  Awaited<ReturnType<FinancialSummaryRepository['dashboard']>>
>;
