import type { DatabaseReader } from '../database/database';
import { parseFinancialDate } from '../dates/dates';
import { readFinancialMovements, summarizeMovements } from './financial-movements';
import { addCents } from './money';

/** Cash is anchored at the opening balance; earlier records are already reflected in it.
 * Cycle activity remains available separately, including explicit retroactive records. */
export async function readCashDetails(db: DatabaseReader, today: string, cycleStart?: string) {
  const end = parseFinancialDate(today);
  const cycle = cycleStart ? parseFinancialDate(cycleStart) : undefined;
  const opening = await db.getFirstAsync<{ start_date: string; amount_cents: number }>(
    'SELECT start_date,amount_cents FROM opening_balance WHERE id=1 AND start_date<=?',
    end,
  );
  const start =
    opening && cycle
      ? opening.start_date < cycle
        ? opening.start_date
        : cycle
      : (opening?.start_date ?? cycle);
  const rows = start ? await readFinancialMovements(db, start, end) : [];
  const tracked = opening ? rows.filter((row) => row.day >= opening.start_date) : rows;
  const trackedFlows = summarizeMovements(tracked);
  const cycleFlows = summarizeMovements(rows.filter((row) => row.day >= (cycle ?? start ?? end)));
  const trackedCycle = cycle
    ? summarizeMovements(tracked.filter((row) => row.day >= cycle))
    : trackedFlows;
  return {
    opening: opening ? { startDate: opening.start_date, amountCents: opening.amount_cents } : null,
    cashCents: opening ? addCents(opening.amount_cents, trackedFlows.cashChangeCents) : null,
    outflowsCents: trackedCycle.outflowsCents,
    cycleFlows,
  };
}

export async function readCashPosition(db: DatabaseReader, today: string, cycleStart?: string) {
  const { cashCents, outflowsCents } = await readCashDetails(db, today, cycleStart);
  return { cashCents, outflowsCents };
}

export type CashDetails = Awaited<ReturnType<typeof readCashDetails>>;
