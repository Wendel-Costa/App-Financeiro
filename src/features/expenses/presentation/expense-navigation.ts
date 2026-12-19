/** One-time navigation result for the mounted cycle list after an expense is saved. */
let savedDate: string | null = null;

export function publishSavedExpenseDate(date: string): void {
  savedDate = date;
}

export function consumeSavedExpenseDate(): string | null {
  const date = savedDate;
  savedDate = null;
  return date;
}
