/** A validated Gregorian civil date; no time or timezone is stored. */
declare const financialDateBrand: unique symbol;
export type FinancialDate = string & { readonly [financialDateBrand]: true };

export type YearMonth = Readonly<{ year: number; month: number }>;
export type DateParts = YearMonth & Readonly<{ day: number }>;

const MIN_YEAR = 1;
const MAX_YEAR = 9999;
const DAY_MS = 86_400_000;

function assertIntegerInRange(value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`Esperado um número inteiro entre ${min} e ${max}.`);
  }
}

export function isLeapYear(year: number): boolean {
  assertIntegerInRange(year, MIN_YEAR, MAX_YEAR);
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  assertIntegerInRange(year, MIN_YEAR, MAX_YEAR);
  assertIntegerInRange(month, 1, 12);
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function makeFinancialDate(year: number, month: number, day: number): FinancialDate {
  assertIntegerInRange(day, 1, daysInMonth(year, month));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` as FinancialDate;
}

export function parseFinancialDate(value: string): FinancialDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || value.length !== 10) {
    throw new RangeError('Informe uma data no formato YYYY-MM-DD.');
  }
  return makeFinancialDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function isFinancialDate(value: unknown): value is FinancialDate {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    parseFinancialDate(value);
    return true;
  } catch {
    return false;
  }
}

export function getDateParts(value: string): DateParts {
  const date = parseFinancialDate(value);
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

/** Uses the device's local calendar, never the UTC portion of an ISO timestamp. */
export function todayLocal(now: Date = new Date()): FinancialDate {
  return makeFinancialDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function formatDateBR(value: string): string {
  const date = parseFinancialDate(value);
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

export function compareDates(left: string, right: string): -1 | 0 | 1 {
  const a = parseFinancialDate(left);
  const b = parseFinancialDate(right);
  return a === b ? 0 : a < b ? -1 : 1;
}

/** UTC is used only as a calendar arithmetic scratchpad, not as a financial timestamp. */
function calendarDay(value: string): number {
  const { year, month, day } = getDateParts(value);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime() / DAY_MS;
}

export function addDays(value: string, offset: number): FinancialDate {
  if (!Number.isSafeInteger(offset)) {
    throw new RangeError('O deslocamento em dias deve ser um inteiro seguro.');
  }
  const target = calendarDay(value) + offset;
  const date = new Date(target * DAY_MS);
  return makeFinancialDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Signed number of civil days from start to end. */
export function daysBetween(start: string, end: string): number {
  return calendarDay(end) - calendarDay(start);
}

export function shiftMonth(year: number, month: number, offset: number): YearMonth {
  assertIntegerInRange(year, MIN_YEAR, MAX_YEAR);
  assertIntegerInRange(month, 1, 12);
  if (!Number.isSafeInteger(offset)) {
    throw new RangeError('O deslocamento em meses deve ser um inteiro seguro.');
  }
  const index = (year - 1) * 12 + month - 1 + offset;
  assertIntegerInRange(index, 0, MAX_YEAR * 12 - 1);
  return { year: Math.floor(index / 12) + 1, month: (index % 12) + 1 };
}

/** Clamp only the effective date; callers must keep the original configured day. */
export function dateInMonth(year: number, month: number, configuredDay: number): FinancialDate {
  assertIntegerInRange(configuredDay, 1, 31);
  return makeFinancialDate(year, month, Math.min(configuredDay, daysInMonth(year, month)));
}

/** Adds calendar months, optionally preserving an original recurring day such as 31. */
export function addMonths(value: string, offset: number, configuredDay?: number): FinancialDate {
  const { year, month, day } = getDateParts(value);
  const target = shiftMonth(year, month, offset);
  return dateInMonth(target.year, target.month, configuredDay ?? day);
}
