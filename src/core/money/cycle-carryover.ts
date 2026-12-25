import { addCents, assertCents, requireNonNegativeCents, subtractCents } from './money';

/** A first-cycle opening balance is not a balance transferred from a previous cycle. */
export type CycleCashSource =
  | Readonly<{ kind: 'unknown' }>
  | Readonly<{ kind: 'opening'; amountCents: number }>
  | Readonly<{ kind: 'carryover'; amountCents: number }>;

/**
 * Gross realized cash flows for the tracked portion of one cycle.
 * Positive carried cash pays outflows before new inflows; a carried deficit is
 * covered by inflows before they become available. Attribution is a cycle total,
 * not a bank-account balance or a reconstruction of intraday ordering.
 */
export function calculateCycleCarryover(
  source: CycleCashSource,
  inflowsCents: number,
  outflowsCents: number,
) {
  requireNonNegativeCents(inflowsCents);
  requireNonNegativeCents(outflowsCents);
  const cashChangeCents = subtractCents(inflowsCents, outflowsCents);
  if (source.kind !== 'unknown') assertCents(source.amountCents);
  const startingCashCents = source.kind === 'unknown' ? null : source.amountCents;
  const previousBalanceCents = source.kind === 'carryover' ? source.amountCents : null;
  const openingAppliedCents = source.kind === 'opening' ? source.amountCents : null;
  const priorSurplusCents =
    startingCashCents === null ? null : Math.max(0, previousBalanceCents ?? 0);
  const priorDeficitCents =
    startingCashCents === null ? null : Math.max(0, -(previousBalanceCents ?? 0));
  const priorSurplusUsedCents =
    priorSurplusCents === null ? null : Math.min(priorSurplusCents, outflowsCents);
  const priorDeficitCoveredCents =
    priorDeficitCents === null ? null : Math.min(priorDeficitCents, inflowsCents);
  const closingCashCents =
    startingCashCents === null ? null : addCents(startingCashCents, cashChangeCents);
  return {
    source: source.kind,
    previousBalanceCents,
    openingAppliedCents,
    startingCashCents,
    inflowsCents,
    outflowsCents,
    cashChangeCents,
    priorSurplusCents,
    priorSurplusUsedCents,
    priorSurplusRemainingCents:
      priorSurplusCents === null || priorSurplusUsedCents === null
        ? null
        : subtractCents(priorSurplusCents, priorSurplusUsedCents),
    priorDeficitCents,
    priorDeficitCoveredCents,
    priorDeficitRemainingCents:
      priorDeficitCents === null || priorDeficitCoveredCents === null
        ? null
        : subtractCents(priorDeficitCents, priorDeficitCoveredCents),
    closingCashCents,
  };
}
export type CycleCarryover = ReturnType<typeof calculateCycleCarryover>;

/** Reserves designate remaining prior surplus provisionally; they never reduce cash brought forward. */
export function attributeCarryoverReserves(carryover: CycleCarryover, reservedCents: number) {
  requireNonNegativeCents(reservedCents);
  const remaining = carryover.priorSurplusRemainingCents;
  const reservedFromPriorSurplusCents =
    remaining === null ? null : Math.min(remaining, reservedCents);
  return {
    reservedFromPriorSurplusCents,
    priorSurplusAvailableCents:
      remaining === null || reservedFromPriorSurplusCents === null
        ? null
        : subtractCents(remaining, reservedFromPriorSurplusCents),
  };
}
