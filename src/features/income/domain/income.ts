import {
  dateInMonth,
  getDateParts,
  parseFinancialDate,
  shiftMonth,
} from '../../../core/dates/dates';
import { assertCents, requirePositiveCents } from '../../../core/money/money';
import { validateSalaryRules, type SalaryRule } from '../../settings/domain/financial-settings';

export const INCOME_KINDS = [
  'salary',
  'freelance',
  'extra',
  'reimbursement',
  'bonus',
  'other',
] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];
export const INCOME_LABELS: Record<IncomeKind, string> = {
  salary: 'Salário',
  freelance: 'Freelance',
  extra: 'Renda extra',
  reimbursement: 'Reembolso',
  bonus: 'Bonificação',
  other: 'Outro',
};
export type IncomeInput = Readonly<{
  date: string;
  kind: IncomeKind;
  description: string;
  amountCents: number;
  accountId: string | null;
}>;
export type Income = IncomeInput &
  Readonly<{
    id: string;
    origin: 'manual' | 'automatic';
    salaryMonth: string | null;
    cancelled: boolean;
  }>;
export type OpeningBalance = Readonly<{ startDate: string; amountCents: number }>;

export function validateOpening(input: OpeningBalance, today: string): void {
  if (parseFinancialDate(input.startDate) > parseFinancialDate(today))
    throw new Error('A data inicial não pode ser futura.');
  assertCents(input.amountCents);
}

export function validateIncome(input: IncomeInput, today: string): IncomeInput {
  if (parseFinancialDate(input.date) > parseFinancialDate(today))
    throw new Error('A entrada não pode ter data futura.');
  if (!INCOME_KINDS.includes(input.kind)) throw new Error('Tipo de entrada inválido.');
  requirePositiveCents(input.amountCents);
  const description = input.description.trim() || INCOME_LABELS[input.kind];
  if ([...description].length > 160 || /\p{Cc}/u.test(description))
    throw new Error('Descrição inválida.');
  return { ...input, description };
}

/** At most one due salary per civil month; use the rule effective on its due date. */
export function dueSalaries(
  rules: readonly SalaryRule[],
  startDate: string,
  today: string,
  includeManual = false,
): { month: string; date: string; rule: SalaryRule }[] {
  validateSalaryRules(rules);
  const start = parseFinancialDate(startDate);
  const end = parseFinancialDate(today);
  const first = rules[0];
  if (!first || start > end || first.effectiveFrom > end) return [];
  const lower = first.effectiveFrom > start ? first.effectiveFrom : start;
  const { year, month } = getDateParts(lower);
  const last = getDateParts(end);
  let cursor = { year, month };
  const result: { month: string; date: string; rule: SalaryRule }[] = [];
  while (cursor.year < last.year || (cursor.year === last.year && cursor.month <= last.month)) {
    for (const [i, rule] of rules.entries()) {
      if (!includeManual && !rule.autoGenerate) continue;
      const date = dateInMonth(cursor.year, cursor.month, rule.receiptDay);
      const next = rules[i + 1];
      if (
        date >= lower &&
        date <= end &&
        date >= rule.effectiveFrom &&
        (!next || date < next.effectiveFrom)
      ) {
        result.push({ month: date.slice(0, 7), date, rule });
        break;
      }
    }
    if (cursor.year === last.year && cursor.month === last.month) break;
    cursor = shiftMonth(cursor.year, cursor.month, 1);
  }
  return result;
}
