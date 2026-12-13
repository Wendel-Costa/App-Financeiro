import {
  addDays,
  dateInMonth,
  getDateParts,
  parseFinancialDate,
  shiftMonth,
  type FinancialDate,
  type YearMonth,
} from '../../../core/dates/dates';

export const DEFAULT_CYCLE_START_DAY = 20;

export type FinancialCycleRule = Readonly<{
  startDay: number;
  effectiveFrom: string | null;
}>;

export type FinancialCycle = Readonly<{
  id: FinancialDate;
  start: FinancialDate;
  endExclusive: FinancialDate;
  endInclusive: FinancialDate;
  referenceMonth: YearMonth;
  configuredStartDay: number;
  ruleEffectiveFrom: string | null;
}>;

export function assertCycleStartDay(day: number): void {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new RangeError('O dia de início do ciclo deve ser um inteiro de 1 a 31.');
  }
}

function regularBounds(date: FinancialDate, day: number) {
  const parts = getDateParts(date);
  const anchor = dateInMonth(parts.year, parts.month, day);
  const month = date < anchor ? shiftMonth(parts.year, parts.month, -1) : parts;
  const following = shiftMonth(month.year, month.month, 1);
  return {
    start: dateInMonth(month.year, month.month, day),
    end: dateInMonth(following.year, following.month, day),
  };
}

export function validateCycleRules(rules: readonly FinancialCycleRule[]): void {
  if (rules.length === 0 || rules[0]?.effectiveFrom !== null) {
    throw new Error('A primeira regra deve abranger o histórico anterior às mudanças.');
  }
  let previous: FinancialCycleRule | undefined;
  for (const rule of rules) {
    assertCycleStartDay(rule.startDay);
    if (previous) {
      if (rule.effectiveFrom === null) {
        throw new Error('Somente a primeira regra pode ter vigência inicial aberta.');
      }
      const effective = parseFinancialDate(rule.effectiveFrom);
      if (previous.effectiveFrom !== null && effective <= previous.effectiveFrom) {
        throw new Error('As vigências devem ser estritamente crescentes.');
      }
      const { year, month } = getDateParts(effective);
      if (effective !== dateInMonth(year, month, previous.startDay)) {
        throw new Error('A mudança deve começar em uma fronteira da regra anterior.');
      }
    }
    previous = rule;
  }
}

export function createInitialCycleRules(
  startDay: number = DEFAULT_CYCLE_START_DAY,
): readonly FinancialCycleRule[] {
  assertCycleStartDay(startDay);
  return [{ startDay, effectiveFrom: null }];
}

export function resolveFinancialCycle(
  value: string,
  rules: readonly FinancialCycleRule[],
): FinancialCycle {
  const date = parseFinancialDate(value);
  validateCycleRules(rules);
  let active = rules[0];
  if (!active) throw new Error('Nenhuma regra de ciclo disponível.');
  for (const rule of rules.slice(1)) {
    if (rule.effectiveFrom !== null && rule.effectiveFrom <= date) {
      active = rule;
    } else {
      break;
    }
  }
  const bounds = regularBounds(date, active.startDay);
  const effective = active.effectiveFrom;
  const start =
    effective !== null && effective > bounds.start ? parseFinancialDate(effective) : bounds.start;
  const endExclusive = bounds.end;
  const endInclusive = addDays(endExclusive, -1);
  const { year, month } = getDateParts(endInclusive);
  return {
    id: start,
    start,
    endExclusive,
    endInclusive,
    referenceMonth: { year, month },
    configuredStartDay: active.startDay,
    ruleEffectiveFrom: effective,
  };
}

export function containsFinancialDate(cycle: FinancialCycle, value: string): boolean {
  const date = parseFinancialDate(value);
  return cycle.start <= date && date < cycle.endExclusive;
}

export function nextFinancialCycle(
  cycle: FinancialCycle,
  rules: readonly FinancialCycleRule[],
): FinancialCycle {
  return resolveFinancialCycle(cycle.endExclusive, rules);
}

export function previousFinancialCycle(
  cycle: FinancialCycle,
  rules: readonly FinancialCycleRule[],
): FinancialCycle {
  return resolveFinancialCycle(addDays(cycle.start, -1), rules);
}

/** Schedule only after the active cycle. Existing scheduled changes are not overwritten. */
export function scheduleCycleRuleChange(
  rules: readonly FinancialCycleRule[],
  newDay: number,
  today: string,
): readonly FinancialCycleRule[] {
  assertCycleStartDay(newDay);
  const current = resolveFinancialCycle(today, rules);
  const last = rules[rules.length - 1];
  if (!last) throw new Error('Nenhuma regra de ciclo disponível.');
  if (last.effectiveFrom !== null && last.effectiveFrom > today) {
    throw new Error('Já existe uma mudança de ciclo programada.');
  }
  if (current.configuredStartDay === newDay) {
    return [...rules];
  }
  const result = [...rules, { startDay: newDay, effectiveFrom: current.endExclusive }];
  validateCycleRules(result);
  return result;
}
