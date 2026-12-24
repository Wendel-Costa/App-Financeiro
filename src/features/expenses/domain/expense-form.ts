import { formatDateBR, parseFinancialDate } from '../../../core/dates/dates';
import { formatBRL, parseBRL } from '../../../core/money/money';
import {
  validateExpense,
  type ExpenseInput,
  type ExpenseKind,
  type PaymentMethod,
} from './expense';

export type ExpenseDraft = {
  date: string;
  name: string;
  amount: string;
  categoryId: string | null;
  paymentMethod: PaymentMethod | null;
  accountId: string | null;
  cardId?: string;
  description: string;
};
export function newExpenseDraft(today: string): ExpenseDraft {
  return {
    date: formatDateBR(today),
    name: '',
    amount: '',
    categoryId: null,
    paymentMethod: null,
    accountId: null,
    description: '',
  };
}
export function parseExpenseDate(value: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) throw new Error('Informe a data no formato DD/MM/AAAA.');
  return parseFinancialDate(`${match[3]}-${match[2]}-${match[1]}`);
}
export function formatExpenseAmount(value: string): string {
  try {
    return formatBRL(parseBRL(value)).replace('R$ ', '');
  } catch {
    return value;
  }
}
export function expenseFromDraft(
  draft: ExpenseDraft,
  today: string,
  kind: ExpenseKind = 'expense',
): ExpenseInput {
  if (!draft.paymentMethod) throw new Error('Selecione uma forma de pagamento.');
  if (!draft.categoryId) throw new Error('Selecione uma categoria.');
  const input = validateExpense(
    {
      date: parseExpenseDate(draft.date),
      name: draft.name,
      amountCents: parseBRL(draft.amount),
      categoryId: draft.categoryId,
      paymentMethod: draft.paymentMethod,
      accountId: draft.paymentMethod === 'credit' ? null : draft.accountId,
      ...(draft.paymentMethod === 'credit' && draft.cardId ? { cardId: draft.cardId } : {}),
      description: draft.description,
      kind,
    },
    today,
  );
  return input;
}

/** Prepopulate the same editor without rounding amounts or losing historical references. */
export function draftFromExpense(expense: ExpenseInput): ExpenseDraft {
  return {
    date: formatDateBR(expense.date),
    name: expense.name,
    amount: formatBRL(expense.amountCents).replace('R$ ', ''),
    categoryId: expense.categoryId,
    paymentMethod: expense.paymentMethod,
    accountId: expense.accountId,
    ...(expense.cardId ? { cardId: expense.cardId } : {}),
    description: expense.description,
  };
}

export function hasExpenseDraftChanges(draft: ExpenseDraft, initial: ExpenseDraft): boolean {
  return (
    draft.date !== initial.date ||
    draft.name !== initial.name ||
    draft.amount !== initial.amount ||
    draft.categoryId !== initial.categoryId ||
    draft.paymentMethod !== initial.paymentMethod ||
    draft.accountId !== initial.accountId ||
    draft.cardId !== initial.cardId ||
    draft.description !== initial.description
  );
}
