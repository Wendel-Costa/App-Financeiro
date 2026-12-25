import { addCents, sumCents } from '../../../core/money/money';
import { attributeCarryoverReserves } from '../../../core/money/cycle-carryover';
import type { CashDetails } from '../../../core/money/cash-position';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import type { CreditLimit } from '../../credit-cards/domain/credit-limit';
import { summarizeLimits } from '../../credit-cards/domain/credit-overview';
import type { FinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import {
  summarizeOccurrences,
  withFixedReserves,
  type FixedOccurrence,
} from '../../fixed-expenses/domain/fixed-occurrence';
import { dueSalaries } from '../../income/domain/income';
import {
  allocationTotals,
  goalProgress,
  type InvestmentAllocation,
} from '../../investments/domain/investment-allocation';
import type { InvestmentGoal } from '../../investments/domain/investment-goal';
import { trackedNetWorth, type summarizeInvestments } from '../../investments/domain/investment';
import type { SalaryRule } from '../../settings/domain/financial-settings';

export function salaryForecast(
  cycle: FinancialCycle,
  rules: readonly SalaryRule[],
  occupiedMonths: readonly string[],
) {
  const schedule = dueSalaries(rules, cycle.start, cycle.endInclusive, true);
  const occupied = new Set(occupiedMonths);
  const pending = schedule.filter((item) => !occupied.has(item.month));
  return {
    plannedCents: rules.length ? sumCents(schedule.map((item) => item.rule.amountCents)) : null,
    pendingCents: rules.length ? sumCents(pending.map((item) => item.rule.amountCents)) : null,
    schedule: schedule.map((item) => ({
      month: item.month,
      date: item.date,
      amountCents: item.rule.amountCents,
      occupied: occupied.has(item.month),
    })),
  };
}

export type FinancialSummaryInput = Readonly<{
  today: string;
  cycle: FinancialCycle;
  cash: CashDetails;
  fixedOccurrences: readonly FixedOccurrence[];
  cards: readonly CreditCard[];
  limits: readonly CreditLimit[];
  portfolio: ReturnType<typeof summarizeInvestments>;
  allocations: readonly InvestmentAllocation[];
  goals: readonly InvestmentGoal[];
  salaryRules: readonly SalaryRule[];
  occupiedSalaryMonths: readonly string[];
}>;

/** One composition of the existing domain rules, for dashboard/report consumers. No writes. */
export function calculateFinancialSummary(input: FinancialSummaryInput) {
  const { today, cycle, cash, cards, limits, portfolio, allocations, goals } = input;
  if (!cash.carryover) throw new Error('Transporte de saldo do ciclo indisponível.');
  const fixed = summarizeOccurrences(input.fixedOccurrences, today);
  const budget = withFixedReserves(cash.cashCents, cash.outflowsCents, fixed.reservedCents);
  const activeLimits = summarizeLimits(cards, limits);
  const debtCents = sumCents(limits.map((limit) => limit.usedCents));
  const classified = allocationTotals(portfolio.contributions, allocations);
  const { netCapitalCents, contributedCents, redeemedCents } = portfolio;
  const forecast = salaryForecast(cycle, input.salaryRules, input.occupiedSalaryMonths);
  return {
    today,
    cycle,
    opening: cash.opening,
    flows: cash.cycleFlows,
    carryover: {
      ...cash.carryover,
      ...attributeCarryoverReserves(cash.carryover, fixed.reservedCents),
    },
    salary: { ...forecast, receivedCents: cash.cycleFlows.salaryCents },
    budget: {
      ...budget,
      // Purchasing capacity is not income, wealth or cash.
      purchasingCapacityCents:
        budget.availableCashCents === null
          ? null
          : addCents(budget.availableCashCents, activeLimits.availableCents),
    },
    fixed,
    credit: {
      ...activeLimits,
      debtCents,
      archivedDebtCents: sumCents(
        limits
          .filter((limit) => cards.some((card) => card.id === limit.cardId && card.archived))
          .map((limit) => limit.usedCents),
      ),
    },
    investments: {
      contributedCents,
      redeemedCents,
      netCapitalCents,
      allocatedCents: classified.allocatedCents,
      unallocatedCents: classified.unallocatedCents,
      goals: goals.map((goal) => ({
        goal,
        ...goalProgress(goal, classified.byGoal.get(goal.id) ?? 0, today),
      })),
    },
    netWorthCents: trackedNetWorth(cash.cashCents, netCapitalCents, debtCents),
  };
}
export type FinancialSummary = ReturnType<typeof calculateFinancialSummary>;
