import { parseFinancialDate } from '../../../core/dates/dates';
import { addCents, subtractCents, sumCents } from '../../../core/money/money';
import type { PaymentMethod } from '../../expenses/domain/expense';

export type FixedOccurrence = Readonly<{
  id: number;
  version: number;
  fixedExpenseId: string;
  revisionId: number;
  month: string;
  dueDate: string;
  cycleStart: string;
  amountCents: number;
  reservedCents: number;
  name: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  accountId: string | null;
  cardId: string | null;
  notes: string;
  state: 'pending' | 'paid' | 'cancelled' | 'withdrawn';
  autoPay: boolean;
  manualOnly: boolean;
  adjusted: boolean;
  reserveEnabled: boolean;
  expenseId: string | null;
  invoiceId: string | null;
  action: 'automatic' | 'manual' | 'correction' | null;
  paidOn: string | null;
  warning: string | null;
}>;
export type OccurrenceKey = Pick<FixedOccurrence, 'id' | 'version'>;

export function occurrenceStatus(item: Pick<FixedOccurrence, 'state' | 'dueDate'>, today: string) {
  const date = parseFinancialDate(today);
  if (item.state !== 'pending') return item.state;
  return parseFinancialDate(item.dueDate) < date ? 'overdue' : 'pending';
}

export function summarizeOccurrences(items: readonly FixedOccurrence[], today: string) {
  const date = parseFinancialDate(today);
  const active = items.filter((item) => item.state === 'pending' || item.state === 'paid');
  const pending = active.filter((item) => item.state === 'pending');
  const total = (rows: readonly FixedOccurrence[]) =>
    sumCents(rows.map((item) => item.amountCents));
  const plannedCents = total(active);
  const pendingCents = total(pending);
  return {
    plannedCents,
    pendingCents,
    paidCents: subtractCents(plannedCents, pendingCents),
    overdueCents: total(pending.filter((item) => item.dueDate < date)),
    reservedCents: sumCents(pending.map((item) => item.reservedCents)),
    pendingCreditCents: total(pending.filter((item) => item.paymentMethod === 'credit')),
  };
}

// Cash already includes fixed payments, other expenses and settled invoices.
export function withFixedReserves(
  cashCents: number | null,
  outflowsCents: number,
  reservedCents: number,
) {
  return {
    cashCents,
    outflowsCents,
    reservedCents,
    availableCashCents: cashCents === null ? null : subtractCents(cashCents, reservedCents),
    committedCents: addCents(outflowsCents, reservedCents),
  };
}
