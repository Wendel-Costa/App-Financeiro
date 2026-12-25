import type { DatabaseReader } from '../database/database';
import { parseFinancialDate } from '../dates/dates';
import { readFinancialMovements, summarizeMovements } from './financial-movements';
import { addCents } from './money';
import { calculateCycleCarryover, type CycleCashSource } from './cycle-carryover';

/** Shared reader of cash and the exact movements in the requested interval.
 * Earlier records are already reflected in the opening balance; they remain
 * visible as gross activity, but must not be counted again toward cash. */
export async function readCashActivity(db: DatabaseReader, today: string, cycleStart?: string) {
  const end = parseFinancialDate(today);
  const cycle = cycleStart ? parseFinancialDate(cycleStart) : undefined;
  if (cycle && cycle > end)
    throw new RangeError('O início do ciclo não pode ser posterior à consulta.');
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
  const movements = rows.filter((row) => row.day >= (cycle ?? start ?? end));
  const cycleFlows = summarizeMovements(movements);
  const trackedCycle = summarizeMovements(
    cycle ? tracked.filter((row) => row.day >= cycle) : tracked,
  );
  let source: CycleCashSource = { kind: 'unknown' };
  if (opening) {
    if (cycle && opening.start_date < cycle) {
      const prior = summarizeMovements(tracked.filter((row) => row.day < cycle));
      source = {
        kind: 'carryover',
        amountCents: addCents(opening.amount_cents, prior.cashChangeCents),
      };
    } else {
      source = { kind: 'opening', amountCents: opening.amount_cents };
    }
  }
  const position = calculateCycleCarryover(
    source,
    addCents(trackedCycle.incomeCents, trackedCycle.redemptionCents),
    trackedCycle.outflowsCents,
  );
  return {
    movements,
    cash: {
      opening: opening
        ? { startDate: opening.start_date, amountCents: opening.amount_cents }
        : null,
      cashCents: position.closingCashCents,
      carryover: cycle ? position : null,
      outflowsCents: trackedCycle.outflowsCents,
      cycleFlows,
    },
  };
}

export async function readCashDetails(db: DatabaseReader, today: string, cycleStart?: string) {
  return (await readCashActivity(db, today, cycleStart)).cash;
}

export async function readCashPosition(db: DatabaseReader, today: string, cycleStart?: string) {
  const { cashCents, outflowsCents } = await readCashDetails(db, today, cycleStart);
  return { cashCents, outflowsCents };
}

export type CashDetails = Awaited<ReturnType<typeof readCashDetails>>;
