import { subtractCents, sumCents } from '../../../core/money/money';
import type { FinancialCycle } from '../../financial-cycles/domain/financial-cycle';
import type { Expense } from '../../expenses/domain/expense';
import type { Contribution, Redemption } from './investment';

export type InvestmentMovement = Readonly<{
  id: string;
  name: string;
  date: string;
  amountCents: number;
}> &
  ({ kind: 'contribution'; paymentMethod: Expense['paymentMethod'] } | { kind: 'redemption' });
export type PortfolioFilter = 'active' | 'redeemed' | 'all';
export type MovementFilter = 'all' | InvestmentMovement['kind'];

function newestFirst(a: { date: string; id: string }, b: { date: string; id: string }) {
  return b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
}

/** The overview already restricts the data to today and excludes cancelled records. */
export function investmentMovements(
  contributions: readonly Contribution[],
  redemptions: readonly Redemption[],
): InvestmentMovement[] {
  const names = new Map(contributions.map(({ expense }) => [expense.id, expense.name]));
  return [
    ...contributions.map(({ expense }): InvestmentMovement => ({
      kind: 'contribution',
      id: expense.id,
      name: expense.name,
      date: expense.date,
      amountCents: expense.amountCents,
      paymentMethod: expense.paymentMethod,
    })),
    ...redemptions.map((item): InvestmentMovement => ({
      kind: 'redemption',
      id: item.id,
      name: names.get(item.contributionId) ?? 'Aporte',
      date: item.date,
      amountCents: item.amountCents,
    })),
  ].sort(newestFirst);
}

/** Period movements, not the capital held at the end of that period. */
export function summarizeInvestmentPeriod(
  movements: readonly InvestmentMovement[],
  cycle: FinancialCycle | null,
) {
  const items = cycle
    ? movements.filter((item) => cycle.start <= item.date && item.date < cycle.endExclusive)
    : movements;
  const contributedCents = sumCents(
    items.filter((item) => item.kind === 'contribution').map((item) => item.amountCents),
  );
  const redeemedCents = sumCents(
    items.filter((item) => item.kind === 'redemption').map((item) => item.amountCents),
  );
  return {
    items,
    contributedCents,
    redeemedCents,
    netMovementCents: subtractCents(contributedCents, redeemedCents),
  };
}

export function filterPortfolio(contributions: readonly Contribution[], filter: PortfolioFilter) {
  return contributions
    .filter(
      (item) =>
        filter === 'all' ||
        (filter === 'active' ? item.remainingCents > 0 : item.remainingCents === 0),
    )
    .sort((a, b) => newestFirst(a.expense, b.expense));
}

// Movements are newest first. A single pass skips gaps without reversing the list.
export function investmentNeighbors(
  movements: readonly InvestmentMovement[],
  cycle: FinancialCycle | null,
) {
  let next: string | null = null;
  if (cycle)
    for (const item of movements) {
      if (item.date < cycle.start) return { previous: item.date, next };
      if (item.date >= cycle.endExclusive) next = item.date;
    }
  return { previous: null, next };
}
