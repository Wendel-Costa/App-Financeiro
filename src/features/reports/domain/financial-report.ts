import {
  addDays,
  dateInMonth,
  getDateParts,
  parseFinancialDate,
  type FinancialDate,
} from '../../../core/dates/dates';
import {
  calculateCycleCarryover,
  type CycleCashSource,
  type CycleCarryover,
} from '../../../core/money/cycle-carryover';
import type { CashDetails } from '../../../core/money/cash-position';
import {
  summarizeMovements,
  type FinancialMovement,
} from '../../../core/money/financial-movements';
import { addCents } from '../../../core/money/money';
import {
  resolveFinancialCycle,
  type FinancialCycle,
  type FinancialCycleRule,
} from '../../financial-cycles/domain/financial-cycle';

export const MAX_REPORT_BUCKETS = 400;
export type ReportGrouping = 'day' | 'month' | 'cycle';
export type ReportInterval = Readonly<{ from: FinancialDate; through: FinancialDate }>;
export type ReportPeriod = ReportInterval &
  Readonly<{
    requestedThrough: FinancialDate;
    today: FinancialDate;
    truncated: boolean;
    cycle: FinancialCycle | null;
  }>;

const earlier = (left: FinancialDate, right: FinancialDate) => (left < right ? left : right);

export function reportPeriod(
  from: string,
  through: string,
  today: string,
  cycle: FinancialCycle | null = null,
): ReportPeriod {
  const start = parseFinancialDate(from);
  const end = parseFinancialDate(through);
  const date = parseFinancialDate(today);
  if (start > end) throw new RangeError('A data inicial deve ser anterior ou igual à final.');
  if (start > date) throw new RangeError('O período futuro ainda não possui valores realizados.');
  return {
    from: start,
    through: earlier(end, date),
    requestedThrough: end,
    today: date,
    truncated: end > date,
    cycle,
  };
}

/** Chronological, non-overlapping observed segments. Cycle labels retain the
 * full effective cycle, even if only part of it is covered by the query. */
export function reportBuckets(
  period: ReportPeriod,
  grouping: ReportGrouping,
  rules: readonly FinancialCycleRule[],
): (ReportInterval & { cycle: FinancialCycle | null })[] {
  if (!['day', 'month', 'cycle'].includes(grouping))
    throw new RangeError('Agrupamento de relatório inválido.');
  if (grouping === 'cycle' && !rules.length)
    throw new Error('Configure o ciclo financeiro para agrupar por ciclos.');
  const buckets: (ReportInterval & { cycle: FinancialCycle | null })[] = [];
  let from = period.from;
  while (from <= period.through) {
    if (buckets.length >= MAX_REPORT_BUCKETS)
      throw new RangeError(
        'O período produz muitos pontos. Reduza o intervalo ou use um agrupamento maior.',
      );
    const cycle = grouping === 'cycle' ? resolveFinancialCycle(from, rules) : null;
    const parts = getDateParts(from);
    const last =
      cycle?.endInclusive ??
      (grouping === 'month' ? dateInMonth(parts.year, parts.month, 31) : from);
    const through = earlier(last, period.through);
    buckets.push({ from, through, cycle });
    if (through === period.through) break;
    from = addDays(through, 1);
  }
  return buckets;
}

export type ReportCash = Readonly<{
  openingCents: number | null;
  closingCents: number | null;
  trackedFrom: FinancialDate | null;
  trackedOpeningCents: number | null;
  trackedInflowsCents: number | null;
  trackedOutflowsCents: number | null;
  trackedChangeCents: number | null;
}>;

function toReportCash(
  interval: ReportInterval,
  opening: CashDetails['opening'],
  position: CycleCarryover,
): ReportCash {
  const trackedFrom =
    opening && opening.startDate <= interval.through
      ? parseFinancialDate(opening.startDate > interval.from ? opening.startDate : interval.from)
      : null;
  return {
    openingCents: trackedFrom === interval.from ? position.startingCashCents : null,
    closingCents: position.closingCashCents,
    trackedFrom,
    trackedOpeningCents: trackedFrom ? position.startingCashCents : null,
    trackedInflowsCents: trackedFrom ? position.inflowsCents : null,
    trackedOutflowsCents: trackedFrom ? position.outflowsCents : null,
    trackedChangeCents: trackedFrom ? position.cashChangeCents : null,
  };
}

/** Same classified movements and cash arithmetic as Home. Read history once,
 * partition requested rows once, and carry the closing balance into each next
 * segment. No SQL query per chart point and no synthetic balance before opening. */
export function summarizeReport(
  period: ReportPeriod,
  buckets: ReturnType<typeof reportBuckets>,
  activity: { movements: readonly FinancialMovement[]; cash: CashDetails },
  hasCommitment: (from: string, through: string) => boolean = () => false,
) {
  const { movements, cash } = activity;
  if (!cash.carryover) throw new Error('Posição de caixa indisponível para o período.');
  const opening = cash.opening;
  const rows = [...movements].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  let cursor = 0;
  let previous = cash.carryover.previousBalanceCents;
  const series = buckets.flatMap((bucket) => {
    const list: FinancialMovement[] = [];
    while (cursor < rows.length) {
      const row = rows[cursor];
      if (!row || row.day > bucket.through) break;
      if (row.day < bucket.from) throw new Error('Movimento fora do intervalo do relatório.');
      list.push(row);
      cursor++;
    }
    const flows = summarizeMovements(list);
    let source: CycleCashSource = { kind: 'unknown' };
    if (opening && opening.startDate <= bucket.through) {
      if (opening.startDate >= bucket.from)
        source = { kind: 'opening', amountCents: opening.amountCents };
      else {
        if (previous === null)
          throw new Error('Saldo anterior indisponível no trecho acompanhado.');
        source = { kind: 'carryover', amountCents: previous };
      }
    }
    const tracked =
      opening && opening.startDate > bucket.from && opening.startDate <= bucket.through
        ? summarizeMovements(list.filter((row) => row.day >= opening.startDate))
        : flows;
    const position = calculateCycleCarryover(
      source,
      addCents(tracked.incomeCents, tracked.redemptionCents),
      tracked.outflowsCents,
    );
    previous = position.closingCashCents;
    if (
      bucket.cycle &&
      !list.length &&
      source.kind !== 'opening' &&
      !hasCommitment(bucket.from, bucket.through)
    )
      return [];
    return [{ ...bucket, flows, cash: toReportCash(bucket, opening, position) }];
  });
  if (cursor !== rows.length || previous !== cash.carryover.closingCashCents)
    throw new Error('A série não corresponde ao período financeiro.');
  return { flows: cash.cycleFlows, cash: toReportCash(period, opening, cash.carryover), series };
}
