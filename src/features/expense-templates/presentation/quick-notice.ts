import type { Expense } from '../../expenses/domain/expense';

// A navigation result from the quick form, consumed by its parent list on focus.
let pending: Expense | null = null;
export function publishQuickNotice(expense: Expense): void {
  pending = expense;
}
export function consumeQuickNotice(): Expense | null {
  const result = pending;
  pending = null;
  return result;
}
