import { parseFinancialDate } from '../../../core/dates/dates';
import { requirePositiveCents } from '../../../core/money/money';

export type PaymentAction = 'manual' | 'automatic' | 'correction' | 'undo';
export type PaymentEvent = {
  id: number;
  invoiceId: string;
  action: PaymentAction;
  effectiveOn: string;
  accountId: string;
  amountCents: number;
  cycleStart: string;
  recordedAt: string;
};
export type PaymentInput = {
  invoiceId: string;
  effectiveOn: string;
  accountId: string;
  expectedCents: number;
  previousId: number | null;
};
export const PAYMENT_ACTIONS: Record<PaymentAction, string> = {
  manual: 'Pagamento manual',
  automatic: 'Pagamento automático',
  correction: 'Correção',
  undo: 'Pagamento desfeito',
};

export function checkPayment(
  input: PaymentInput,
  today: string,
  lastPurchase: string,
  totalCents: number,
) {
  if (requirePositiveCents(input.expectedCents) !== totalCents)
    throw new Error('O valor da fatura mudou. Confira o total atualizado.');
  const paidOn = parseFinancialDate(input.effectiveOn);
  if (paidOn > parseFinancialDate(today))
    throw new Error('A data de pagamento não pode ser futura.');
  if (paidOn < parseFinancialDate(lastPurchase))
    throw new Error('O pagamento não pode ser anterior à última compra.');
  if (!input.accountId) throw new Error('Selecione a conta de pagamento.');
  return paidOn;
}
