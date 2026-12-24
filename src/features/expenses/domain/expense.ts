import { parseFinancialDate } from '../../../core/dates/dates';
import { requirePositiveCents, sumCents, type Cents } from '../../../core/money/money';

export const PAYMENT_METHODS = ['debit', 'credit', 'pix', 'cash', 'boleto'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  debit: 'Débito',
  credit: 'Crédito',
  pix: 'Pix',
  cash: 'Dinheiro',
  boleto: 'Boleto',
};
export type ExpenseKind = 'expense' | 'investment';
export type ExpenseOrigin = 'manual' | 'template' | 'fixed' | 'system' | 'import';
export type ExpenseInput = Readonly<{
  date: string;
  name: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  amountCents: Cents;
  accountId: string | null;
  cardId?: string;
  description: string;
  kind: ExpenseKind;
}>;
export type Expense = ExpenseInput &
  Readonly<{
    id: string;
    invoiceId?: string;
    origin: ExpenseOrigin;
    cancelled: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateExpense(input: ExpenseInput, today: string): ExpenseInput {
  const date = parseFinancialDate(input.date);
  if (date > parseFinancialDate(today)) throw new Error('A data do gasto não pode ser futura.');
  const name = input.name.trim();
  const description = input.description.trim();
  if (!name || [...name].length > 160 || /\p{Cc}/u.test(name))
    throw new Error('Nome do gasto inválido.');
  if ([...description].length > 500 || /\p{Cc}/u.test(description))
    throw new Error('Descrição inválida.');
  if (!UUID.test(input.categoryId)) throw new Error('Selecione uma categoria válida.');
  if (!PAYMENT_METHODS.includes(input.paymentMethod))
    throw new Error('Forma de pagamento inválida.');
  if (input.kind !== 'expense' && input.kind !== 'investment')
    throw new Error('Tipo de movimentação inválido.');
  if (input.accountId !== null && !UUID.test(input.accountId)) throw new Error('Conta inválida.');
  if (
    input.paymentMethod !== 'cash' &&
    input.paymentMethod !== 'credit' &&
    input.accountId === null
  )
    throw new Error('Selecione uma conta.');
  if (input.paymentMethod === 'credit') {
    if (!input.cardId || !UUID.test(input.cardId))
      throw new Error('Selecione um cartão de crédito.');
  } else if (input.cardId !== undefined) {
    throw new Error('Cartão só pode ser vinculado a compras no crédito.');
  }
  requirePositiveCents(input.amountCents);
  return { ...input, date, name, description };
}

/** The ordinary non-credit path never bypasses the joint investment or credit service. */
export function assertManualExpense(input: ExpenseInput): void {
  if (input.paymentMethod === 'credit')
    throw new Error('Compras no crédito exigem integração com cartão e fatura.');
  if (input.kind !== 'expense') throw new Error('Investimentos exigem integração com aportes.');
}

export function canEditExpense(expense: Expense): boolean {
  return (
    !expense.cancelled &&
    (expense.origin === 'manual' || expense.origin === 'template') &&
    expense.kind === 'expense'
  );
}

/** Raw outgoing principal and consumption are separate; credit is listed in its own module. */
export function summarizeExpenseAmounts(expenses: readonly Expense[]) {
  const active = expenses.filter((item) => !item.cancelled && item.paymentMethod !== 'credit');
  return {
    consumptionCents: sumCents(
      active.filter((item) => item.kind === 'expense').map((item) => item.amountCents),
    ),
    contributionCents: sumCents(
      active.filter((item) => item.kind === 'investment').map((item) => item.amountCents),
    ),
  };
}
