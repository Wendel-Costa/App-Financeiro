import { parseFinancialDate } from '../../../core/dates/dates';
import { sumCents } from '../../../core/money/money';
import {
  invoiceStatus,
  type InvoiceLine,
  type InvoiceStatus,
} from '../../credit-invoices/domain/credit-cycle';
import {
  nextFinancialCycle,
  resolveFinancialCycle,
  type FinancialCycleRule,
} from '../../financial-cycles/domain/financial-cycle';
import type { CreditCard } from './credit-card';
import type { CreditLimit } from './credit-limit';

export type InvoiceGroup = 'pending' | 'paid';
export type OverviewItem = InvoiceLine & {
  status: InvoiceStatus;
  card: CreditCard;
  period: 'previous' | 'current' | 'future' | null;
};

export function summarizeLimits(cards: readonly CreditCard[], limits: readonly CreditLimit[]) {
  const byCard = new Map(limits.map((limit) => [limit.cardId, limit]));
  const rows = cards
    .filter((card) => !card.archived)
    .map((card) => {
      const limit = byCard.get(card.id);
      if (!limit) throw new Error('Limite indisponível. Atualize os cartões.');
      return limit;
    });
  const limitCents = sumCents(rows.map((row) => row.limitCents));
  const usedCents = sumCents(rows.map((row) => row.usedCents));
  // A card over its limit cannot consume another card's available credit.
  const availableCents = sumCents(rows.map((row) => row.availableCents));
  const excessCents = sumCents(rows.map((row) => Math.max(0, row.usedCents - row.limitCents)));
  return {
    limitCents,
    usedCents,
    availableCents,
    excessCents,
    percent: limitCents === 0 ? null : 100 * (usedCents / limitCents),
  };
}

function total(items: readonly InvoiceLine[]) {
  return sumCents(items.map((item) => item.totalCents));
}

export function creditOverview(
  cards: readonly CreditCard[],
  limits: readonly CreditLimit[],
  invoices: readonly InvoiceLine[],
  rules: readonly FinancialCycleRule[],
  today: string,
  selectedId: string | null,
) {
  parseFinancialDate(today);
  const selected =
    cards.find((card) => card.id === selectedId) ?? (cards.length === 1 ? cards[0] : undefined);
  const visible = selected ? [selected] : cards;
  const byId = new Map(visible.map((card) => [card.id, card]));
  const current = rules.length ? resolveFinancialCycle(today, rules) : null;
  const next = current ? nextFinancialCycle(current, rules) : null;
  const pending: OverviewItem[] = [];
  const paid: OverviewItem[] = [];
  for (const invoice of invoices) {
    const card = byId.get(invoice.cardId);
    if (!card) continue;
    const status = invoiceStatus(invoice, today);
    const date = invoice.paidOn ?? invoice.dueDate;
    const item: OverviewItem = {
      ...invoice,
      card,
      status,
      period: !current
        ? null
        : date < current.start
          ? 'previous'
          : date < current.endExclusive
            ? 'current'
            : 'future',
    };
    (status === 'paid' ? paid : pending).push(item);
  }
  pending.sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) ||
      a.card.name.localeCompare(b.card.name) ||
      a.id.localeCompare(b.id),
  );
  paid.sort(
    (a, b) =>
      (b.paidOn ?? '').localeCompare(a.paidOn ?? '') ||
      b.closingDate.localeCompare(a.closingDate) ||
      a.id.localeCompare(b.id),
  );
  const future = pending.filter((item) => item.period === 'future');
  const active = visible.filter((card) => !card.archived);
  return {
    selected,
    pending,
    paid,
    limits: active.length ? summarizeLimits(active, limits) : null,
    archivedCents: total(pending.filter((item) => item.card.archived)),
    overdueCents: total(pending.filter((item) => item.status === 'overdue')),
    forecast:
      current && next
        ? {
            current,
            next,
            currentCents: total(pending.filter((item) => item.period === 'current')),
            nextCents: total(future.filter((item) => item.dueDate < next.endExclusive)),
            futureCents: total(future),
          }
        : null,
  };
}
export type CreditOverview = ReturnType<typeof creditOverview>;
