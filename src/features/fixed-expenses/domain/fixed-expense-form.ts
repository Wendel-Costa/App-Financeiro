import { formatDateBR } from '../../../core/dates/dates';
import { formatBRL, parseBRL, sumCents } from '../../../core/money/money';
import type { PaymentMethod } from '../../expenses/domain/expense';
import { parseExpenseDate } from '../../expenses/domain/expense-form';
import { parseDayInput } from '../../settings/domain/financial-settings';
import { validateFixedExpense, type FixedExpenseRevision } from './fixed-expense';

export type FixedDraft = {
  name: string;
  amount: string;
  categoryId: string | null;
  paymentMethod: PaymentMethod | null;
  accountId: string | null;
  cardId: string | null;
  billingDay: string;
  startDate: string;
  endDate: string;
  notes: string;
  autoPay: boolean;
  state: 'active' | 'inactive' | 'archived';
};

export function newFixedDraft(today: string): FixedDraft {
  return {
    name: '',
    amount: '',
    categoryId: null,
    paymentMethod: null,
    accountId: null,
    cardId: null,
    billingDay: '',
    startDate: formatDateBR(today),
    endDate: '',
    notes: '',
    autoPay: false,
    state: 'active',
  };
}

export function draftFromFixed(item: FixedExpenseRevision): FixedDraft {
  if (item.state === 'deleted') throw new Error('Gasto fixo excluído.');
  return {
    name: item.name,
    amount: formatBRL(item.amountCents).replace('R$ ', ''),
    categoryId: item.categoryId,
    paymentMethod: item.paymentMethod,
    accountId: item.accountId,
    cardId: item.cardId,
    billingDay: String(item.billingDay),
    startDate: formatDateBR(item.startDate),
    endDate: item.endDate ? formatDateBR(item.endDate) : '',
    notes: item.notes,
    autoPay: item.autoPay,
    state: item.state,
  };
}

export function inputFromFixedDraft(draft: FixedDraft) {
  if (!draft.categoryId) throw new Error('Selecione uma categoria.');
  if (!draft.paymentMethod) throw new Error('Selecione uma forma de pagamento.');
  return validateFixedExpense({
    name: draft.name,
    amountCents: parseBRL(draft.amount),
    categoryId: draft.categoryId,
    paymentMethod: draft.paymentMethod,
    accountId: draft.paymentMethod === 'credit' ? null : draft.accountId,
    cardId: draft.paymentMethod === 'credit' ? draft.cardId : null,
    billingDay: parseDayInput(draft.billingDay),
    startDate: parseExpenseDate(draft.startDate),
    endDate: draft.endDate.trim() ? parseExpenseDate(draft.endDate) : null,
    notes: draft.notes,
    autoPay: draft.autoPay,
  });
}

export function summarizeRecurring(
  items: readonly FixedExpenseRevision[],
  today: string,
  salaryCents: number | null,
) {
  const active = items.filter(
    (item) =>
      item.state === 'active' &&
      item.startDate <= today &&
      (!item.endDate || item.endDate >= today),
  );
  const monthlyCents = sumCents(active.map((item) => item.amountCents));
  return {
    count: active.length,
    monthlyCents,
    salaryPercent:
      salaryCents !== null && salaryCents > 0 ? (monthlyCents / salaryCents) * 100 : null,
  };
}
