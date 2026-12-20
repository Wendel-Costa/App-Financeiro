import {
  addDays,
  dateInMonth,
  getDateParts,
  parseFinancialDate,
  shiftMonth,
  type FinancialDate,
} from '../../../core/dates/dates';
import {
  formatBRL,
  requireNonNegativeCents,
  requirePositiveCents,
} from '../../../core/money/money';

export type CreditCalendar = Readonly<{
  closingDay: number;
  dueDay: number;
  closingInclusive: boolean;
}>;
export type CreditCycle = Readonly<{
  start: FinancialDate;
  endExclusive: FinancialDate;
  closingDate: FinancialDate;
  dueDate: FinancialDate;
}>;
export type CreditInvoice = CreditCycle & {
  id: string;
  cardId: string;
  paidOn: FinancialDate | null;
};
export type InvoicePurchase = {
  id: string;
  date: string;
  name: string;
  categoryId: string;
  amountCents: number;
};
export type InvoiceSummary = CreditInvoice & { totalCents: number; purchases: InvoicePurchase[] };
export type InvoiceStatus = 'open' | 'closed' | 'overdue' | 'paid';
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  open: 'Aberta',
  closed: 'Aguardando pagamento',
  overdue: 'Vencida',
  paid: 'Paga',
};

/** Each civil date belongs to exactly one interval; month-end clamping preserves configured days. */
export function resolveCreditCycle(value: string, calendar: CreditCalendar): CreditCycle {
  const date = parseFinancialDate(value);
  const { closingDay, dueDay, closingInclusive } = calendar;
  if (
    !Number.isInteger(closingDay) ||
    closingDay < 1 ||
    closingDay > 31 ||
    !Number.isInteger(dueDay) ||
    dueDay < 1 ||
    dueDay > 31 ||
    typeof closingInclusive !== 'boolean'
  )
    throw new Error('Calendário do cartão inválido.');
  const parts = getDateParts(date);
  const thisClose = dateInMonth(parts.year, parts.month, closingDay);
  const month =
    date < thisClose || (closingInclusive && date === thisClose)
      ? { year: parts.year, month: parts.month }
      : shiftMonth(parts.year, parts.month, 1);
  const closingDate = dateInMonth(month.year, month.month, closingDay);
  let start: FinancialDate;
  if (month.year === 1 && month.month === 1) {
    start = dateInMonth(1, 1, 1);
  } else {
    const previous = shiftMonth(month.year, month.month, -1);
    const previousClose = dateInMonth(previous.year, previous.month, closingDay);
    start = closingInclusive ? addDays(previousClose, 1) : previousClose;
  }
  const endExclusive = closingInclusive ? addDays(closingDate, 1) : closingDate;
  // A configured due day <= closing day means due in the next month.
  // If different days clamp to the same date, the due date may equal closing.
  const dueMonth = dueDay <= closingDay ? shiftMonth(month.year, month.month, 1) : month;
  const dueDate = dateInMonth(dueMonth.year, dueMonth.month, dueDay);
  return { start, endExclusive, closingDate, dueDate };
}
export function invoiceStatus(
  invoice: Pick<CreditInvoice, 'endExclusive' | 'dueDate' | 'paidOn'>,
  today: string,
): InvoiceStatus {
  const date = parseFinancialDate(today);
  if (invoice.paidOn !== null && invoice.paidOn <= date) return 'paid';
  if (date > invoice.dueDate) return 'overdue';
  if (date >= invoice.endExclusive) return 'closed';
  return 'open';
}
/** Baseline transaction guard; subsequent commit expands the user-facing limit workflow. */
export function assertAvailableCredit(
  limitCents: number,
  usedCents: number,
  amountCents: number,
): void {
  requireNonNegativeCents(limitCents);
  requireNonNegativeCents(usedCents);
  requirePositiveCents(amountCents);
  const available = Math.max(0, limitCents - usedCents);
  if (amountCents > available)
    throw new Error(
      `Limite insuficiente.\nDisponível: ${formatBRL(available)}\nValor da compra: ${formatBRL(amountCents)}\nExcede o limite em ${formatBRL(amountCents - available)}.`,
    );
}
