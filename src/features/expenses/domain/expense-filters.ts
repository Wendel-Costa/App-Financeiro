import { PAYMENT_LABELS, type Expense, type PaymentMethod } from './expense';

export const EXPENSE_SORTS = ['recent', 'oldest', 'highest', 'lowest'] as const;
export type ExpenseSort = (typeof EXPENSE_SORTS)[number];
export const SORT_LABELS: Record<ExpenseSort, string> = {
  recent: 'Mais recentes',
  oldest: 'Mais antigos',
  highest: 'Maior valor',
  lowest: 'Menor valor',
};

export type ExpenseFilters = {
  query: string;
  categoryId: string | null;
  accountId: string | null;
  paymentMethod: PaymentMethod | null;
  sort: ExpenseSort;
};
export const NO_ACCOUNT = 'no-account';
export const DEFAULT_EXPENSE_FILTERS: ExpenseFilters = {
  query: '',
  categoryId: null,
  accountId: null,
  paymentMethod: null,
  sort: 'recent',
};
type Named = { id: string; name: string };

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function hasExpenseFilters(filters: ExpenseFilters): boolean {
  return Boolean(
    filters.query.trim() ||
    filters.categoryId !== null ||
    filters.accountId !== null ||
    filters.paymentMethod !== null ||
    filters.sort !== 'recent',
  );
}

export function filterExpenses(
  expenses: readonly Expense[],
  filters: ExpenseFilters,
  categories: readonly Named[],
  accounts: readonly Named[],
): Expense[] {
  const categoryNames = new Map(categories.map((item) => [item.id, item.name]));
  const accountNames = new Map(accounts.map((item) => [item.id, item.name]));
  const words = normalize(filters.query).split(/\s+/).filter(Boolean);
  const result = expenses.filter((expense) => {
    if (expense.cancelled) return false;
    if (filters.categoryId !== null && expense.categoryId !== filters.categoryId) return false;
    if (
      filters.accountId === NO_ACCOUNT
        ? expense.accountId !== null
        : filters.accountId !== null && expense.accountId !== filters.accountId
    )
      return false;
    if (filters.paymentMethod !== null && expense.paymentMethod !== filters.paymentMethod)
      return false;
    if (words.length === 0) return true;
    const searchable = normalize(
      [
        expense.name,
        expense.description,
        categoryNames.get(expense.categoryId) ?? '',
        expense.accountId ? (accountNames.get(expense.accountId) ?? '') : 'Sem conta',
        PAYMENT_LABELS[expense.paymentMethod],
      ].join(' '),
    );
    return words.every((word) => searchable.includes(word));
  });
  function recent(a: Expense, b: Expense) {
    return (
      b.date.localeCompare(a.date) ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.id.localeCompare(b.id)
    );
  }
  return result.sort((a, b) => {
    switch (filters.sort) {
      case 'oldest':
        return (
          a.date.localeCompare(b.date) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id)
        );
      case 'highest':
        return b.amountCents - a.amountCents || recent(a, b);
      case 'lowest':
        return a.amountCents - b.amountCents || recent(a, b);
      default:
        return recent(a, b);
    }
  });
}
