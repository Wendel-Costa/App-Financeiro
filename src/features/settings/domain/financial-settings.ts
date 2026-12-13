import { addDays, parseFinancialDate } from '../../../core/dates/dates';
import { parseBRL, requirePositiveCents } from '../../../core/money/money';
import { assertCycleStartDay } from '../../financial-cycles/domain/financial-cycle';

export type SalaryPreferences = Readonly<{
  amountCents: number;
  receiptDay: number;
  autoGenerate: boolean;
  accountId?: string;
}>;

export type SalaryRule = SalaryPreferences & Readonly<{ effectiveFrom: string }>;

export const DEFAULT_AUTOMATIONS = {
  autoPayInvoices: true,
  reserveFixedExpenses: true,
  autoPayFixedExpenses: false,
} as const;

export type AutomationPreferences = {
  readonly [K in keyof typeof DEFAULT_AUTOMATIONS]: boolean;
};

export function parseDayInput(input: string): number {
  if (!/^\d{1,2}$/.test(input.trim())) {
    throw new RangeError('Informe um dia inteiro entre 1 e 31.');
  }
  const day = Number(input.trim());
  assertCycleStartDay(day);
  return day;
}

export function validateSalary(input: SalaryPreferences): void {
  requirePositiveCents(input.amountCents);
  assertCycleStartDay(input.receiptDay);
  if (
    input.accountId !== undefined &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.accountId)
  )
    throw new Error('Conta inválida.');
  if (typeof input.autoGenerate !== 'boolean') throw new Error('Preferência salarial inválida.');
}

export function parseSalaryInput(
  amount: string,
  day: string,
  autoGenerate: boolean,
): SalaryPreferences {
  const result = { amountCents: parseBRL(amount), receiptDay: parseDayInput(day), autoGenerate };
  validateSalary(result);
  return result;
}

export function validateSalaryRules(rules: readonly SalaryRule[]): void {
  let previous = '';
  for (const rule of rules) {
    validateSalary(rule);
    const effective = parseFinancialDate(rule.effectiveFrom);
    if (effective <= previous) throw new Error('Vigências salariais inválidas.');
    previous = effective;
  }
}

export function salaryRuleOn(rules: readonly SalaryRule[], date: string): SalaryRule | null {
  const day = parseFinancialDate(date);
  validateSalaryRules(rules);
  return [...rules].reverse().find((rule) => rule.effectiveFrom <= day) ?? null;
}

/** First configuration takes effect today; subsequent edits take effect tomorrow.
 * Only a not-yet-effective revision may be replaced. No historical rule is rewritten.
 */
export function planSalaryChange(
  rules: readonly SalaryRule[],
  input: SalaryPreferences,
  today: string,
): SalaryRule | null {
  validateSalaryRules(rules);
  validateSalary(input);
  const date = parseFinancialDate(today);
  const last = rules[rules.length - 1];
  if (last && last.effectiveFrom > addDays(date, 1)) {
    throw new Error(
      'Existe uma configuração salarial futura incompatível com a data do dispositivo.',
    );
  }
  if (
    last &&
    last.amountCents === input.amountCents &&
    last.receiptDay === input.receiptDay &&
    last.autoGenerate === input.autoGenerate &&
    last.accountId === input.accountId
  )
    return null;
  return { ...input, effectiveFrom: last ? addDays(date, 1) : date };
}

export function validateAutomations(value: AutomationPreferences): void {
  for (const key of Object.keys(DEFAULT_AUTOMATIONS) as (keyof AutomationPreferences)[]) {
    if (typeof value[key] !== 'boolean') throw new Error('Preferência de automação inválida.');
  }
}
