import {
  formatBRL,
  requireNonNegativeCents,
  requirePositiveCents,
} from '../../../core/money/money';

export type CreditLimit = Readonly<{
  cardId: string;
  limitCents: number;
  usedCents: number;
  availableCents: number;
  utilizationPercent: number | null;
}>;

/** No rounding of monetary values; percentage is display-only. */
export function creditLimit(cardId: string, limitCents: number, usedCents: number): CreditLimit {
  requireNonNegativeCents(limitCents);
  requireNonNegativeCents(usedCents);
  return {
    cardId,
    limitCents,
    usedCents,
    availableCents: Math.max(0, limitCents - usedCents),
    utilizationPercent: limitCents === 0 ? null : (usedCents / limitCents) * 100,
  };
}
export class InsufficientCreditError extends Error {
  readonly exceededCents: number;
  constructor(
    readonly availableCents: number,
    readonly purchaseCents: number,
  ) {
    super(
      `Limite insuficiente.\nDisponível: ${formatBRL(availableCents)}\nValor da compra: ${formatBRL(purchaseCents)}\nExcede o limite em ${formatBRL(purchaseCents - availableCents)}.`,
    );
    this.name = 'InsufficientCreditError';
    this.exceededCents = purchaseCents - availableCents;
  }
}
export function assertAvailableCredit(
  limitCents: number,
  usedCents: number,
  amountCents: number,
): void {
  const { availableCents } = creditLimit('', limitCents, usedCents);
  requirePositiveCents(amountCents);
  if (amountCents > availableCents) throw new InsufficientCreditError(availableCents, amountCents);
}
