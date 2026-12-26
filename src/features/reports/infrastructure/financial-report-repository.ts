import {
  readSpending,
  spendingTotals,
  readReserves,
  availableOn,
} from '../../../core/money/spending';
import { sumCents } from '../../../core/money/money';
import { readCreditLimits } from '../../credit-cards/infrastructure/credit-limit-repository';
import { readCards } from '../../credit-cards/infrastructure/credit-card-repository';
import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { readCashActivity } from '../../../core/money/cash-position';
import {
  readConsumptionCategories,
  readPurchasePaymentTotals,
} from '../../expenses/infrastructure/expense-aggregates';
import {
  resolveFinancialCycle,
  type FinancialCycleRule,
} from '../../financial-cycles/domain/financial-cycle';
import { readRules } from '../../financial-cycles/infrastructure/cycle-rule-repository';
import { salaryForecast } from '../../financial-summary/domain/financial-summary';
import { summarizeOccurrences } from '../../fixed-expenses/domain/fixed-occurrence';
import { readCycleOccurrences } from '../../fixed-expenses/infrastructure/fixed-occurrence-repository';
import { readSalaryRules } from '../../settings/infrastructure/financial-settings-repository';
import {
  reportBuckets,
  reportPeriod,
  summarizeReport,
  type ReportGrouping,
  type ReportPeriod,
} from '../domain/financial-report';

async function readReport(
  db: DatabaseReader,
  period: ReportPeriod,
  grouping: ReportGrouping,
  rules: readonly FinancialCycleRule[],
) {
  // Validate the grouping and bound the number of points before loading movements.
  const buckets = reportBuckets(period, grouping, rules);
  const activity = await readCashActivity(db, period.through, period.from);
  const categories = await readConsumptionCategories(db, period.from, period.through);
  const paymentMethods = await readPurchasePaymentTotals(db, period.from, period.through);
  // Only the explicitly selected open cycle has a current forecast. Historical
  // positions/reservations cannot be reconstructed from mutable current state.
  const cycle = period.cycle;
  let forecast = null;
  if (cycle && cycle.start <= period.today && period.today < cycle.endExclusive) {
    const salaryRules = await readSalaryRules(db);
    const occupied = await db.getAllAsync<{ salary_month: string }>(
      'SELECT salary_month FROM income WHERE salary_month IS NOT NULL',
    );
    forecast = {
      asOf: period.today,
      cycle,
      salary: salaryForecast(
        cycle,
        salaryRules,
        occupied.map((row) => row.salary_month),
      ),
      fixed: summarizeOccurrences(await readCycleOccurrences(db, cycle.start), period.today),
    };
  }

  // Include already materialized commitments within the chosen interval, even before their due date.
  const spendingThrough = period.requestedThrough;
  const events = await readSpending(db, period.from, spendingThrough);
  const spending = spendingTotals(events, period.from, spendingThrough);
  const summary = summarizeReport(period, buckets, activity, (from, through) =>
    events.some((e) => e.fixed === 1 && e.day >= from && e.day <= through),
  );
  const reserveStart = rules.length ? resolveFinancialCycle(period.from, rules).start : period.from;
  const reserves = await readReserves(db, reserveStart, period.through);
  const availableCents = availableOn(summary.cash.closingCents, period.through, rules, reserves);
  const activeCards = new Set((await readCards(db, false)).map((card) => card.id));
  const creditFreeCents =
    period.through === period.today
      ? sumCents(
          (await readCreditLimits(db, null, period.today))
            .filter((l) => activeCards.has(l.cardId))
            .map((l) => l.availableCents),
        )
      : null;
  const series = summary.series.map((point) => ({
    ...point,
    ...spendingTotals(events, point.from, point.through),
    availableCents: availableOn(point.cash.closingCents, point.through, rules, reserves),
  }));
  // Keep buckets with fixed commitments even if no actual cash movement occurred.
  return {
    spending,
    availableCents,
    creditFreeCents,
    upcomingFixedCents:
      spendingTotals(events, period.through, spendingThrough).fixedCents -
      spendingTotals(events, period.through, period.through).fixedCents,
    period,
    grouping,
    ...summary,
    series,
    categories,
    paymentMethods,
    forecast,
  };
}

export type FinancialReport = Awaited<ReturnType<typeof readReport>>;

/** Reports never reconcile or mutate data. Each request is one queued read on
 * the same connection; callers may request the C31 coordinator beforehand. */
export class FinancialReportRepository {
  constructor(private readonly session: DatabaseSession) {}

  forCycle(
    selectedDate: string,
    today: string,
    grouping: ReportGrouping = 'day',
  ): Promise<FinancialReport | null> {
    return this.session.read(async (db) => {
      const date = parseFinancialDate(today);
      const selected = parseFinancialDate(selectedDate);
      const rules = await readRules(db);
      if (!rules.length) return null;
      const cycle = resolveFinancialCycle(selected, rules);
      return readReport(
        db,
        reportPeriod(cycle.start, cycle.endInclusive, date, cycle),
        grouping,
        rules,
      );
    });
  }

  /** Both dates are inclusive for the calendar-facing API. A partly future
   * interval is clipped to today, while a wholly future interval is rejected. */
  forPeriod(
    from: string,
    through: string,
    today: string,
    grouping: ReportGrouping = 'month',
  ): Promise<FinancialReport> {
    return this.session.read(async (db) => {
      const period = reportPeriod(from, through, today);
      const rules = await readRules(db);
      return readReport(db, period, grouping, rules);
    });
  }
}
