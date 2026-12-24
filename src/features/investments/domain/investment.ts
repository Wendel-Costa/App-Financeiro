import { parseFinancialDate } from '../../../core/dates/dates';
import {
  addCents,
  requireNonNegativeCents,
  requirePositiveCents,
  subtractCents,
  sumCents,
} from '../../../core/money/money';
import type { Expense } from '../../expenses/domain/expense';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type RedemptionInput = Readonly<{
  contributionId: string;
  date: string;
  amountCents: number;
  accountId: string | null;
  notes: string;
}>;
export type Redemption = RedemptionInput &
  Readonly<{
    id: string;
    version: number;
    cancelled: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
export type Contribution = Readonly<{
  expense: Expense;
  redeemedCents: number;
  remainingCents: number;
}>;
export function validateRedemption(input: RedemptionInput, today: string): RedemptionInput {
  const date = parseFinancialDate(input.date);
  if (date > parseFinancialDate(today)) throw new Error('A data do resgate não pode ser futura.');
  requirePositiveCents(input.amountCents);
  if (!UUID.test(input.contributionId)) throw new Error('Selecione um aporte válido.');
  if (input.accountId !== null && !UUID.test(input.accountId))
    throw new Error('Selecione uma conta válida.');
  const notes = input.notes.trim();
  if ([...notes].length > 500 || /\p{Cc}/u.test(notes)) throw new Error('Observações inválidas.');
  return { ...input, date, notes };
}
export function canEditContribution(expense: Expense) {
  return expense.kind === 'investment' && expense.origin === 'manual' && !expense.cancelled;
}
export function contributionBalance(amountCents: number, redeemedCents: number): number {
  requirePositiveCents(amountCents);
  requireNonNegativeCents(redeemedCents);
  if (redeemedCents > amountCents) throw new Error('Resgate excede o capital disponível.');
  return subtractCents(amountCents, redeemedCents);
}
export function summarizeInvestments(
  expenses: readonly Expense[],
  redemptions: readonly Redemption[],
) {
  const used = new Map<string, number>();
  for (const redemption of redemptions) {
    if (!redemption.cancelled)
      used.set(
        redemption.contributionId,
        addCents(used.get(redemption.contributionId) ?? 0, redemption.amountCents),
      );
  }
  const contributions = expenses
    .filter((item) => !item.cancelled && item.kind === 'investment')
    .map((expense) => {
      const redeemedCents = used.get(expense.id) ?? 0;
      used.delete(expense.id);
      return {
        expense,
        redeemedCents,
        remainingCents: contributionBalance(expense.amountCents, redeemedCents),
      };
    });
  if (used.size) throw new Error('Resgate sem aporte ativo.');
  return {
    contributions,
    contributedCents: sumCents(contributions.map((item) => item.expense.amountCents)),
    redeemedCents: sumCents(contributions.map((item) => item.redeemedCents)),
    netCapitalCents: sumCents(contributions.map((item) => item.remainingCents)),
  };
}
export function trackedNetWorth(
  cashCents: number | null,
  netCapitalCents: number,
  debtCents: number,
) {
  requireNonNegativeCents(netCapitalCents);
  requireNonNegativeCents(debtCents);
  return cashCents === null ? null : subtractCents(addCents(cashCents, netCapitalCents), debtCents);
}
