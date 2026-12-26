import type { DatabaseReader } from '../database/database';
import { sumCents, subtractCents } from './money';
import {
  resolveFinancialCycle,
  type FinancialCycleRule,
} from '../../features/financial-cycles/domain/financial-cycle';

type SpendingEvent = { day: string; amountCents: number; fixed: number };
export type ReserveRecord = { cycleStart: string; amountCents: number; paidOn: string | null };
// Fixed obligations belong to their due date. Their cash/credit settlement
// still affects the actual cash balance, but must not count as spending twice.
export async function readSpending(
  db: DatabaseReader,
  from: string,
  through: string,
): Promise<SpendingEvent[]> {
  return db.getAllAsync<SpendingEvent>(
    `
 SELECT date AS day,amount_cents AS amountCents,0 AS fixed FROM expenses
 WHERE cancelled=0 AND kind='expense' AND payment_method<>'credit' AND fixed_occurrence_id IS NULL AND date BETWEEN ? AND ?
 UNION ALL SELECT p.effective_on,p.amount_cents-COALESCE((SELECT SUM(e.amount_cents)
 FROM expenses e WHERE e.invoice_id=p.invoice_id AND e.cancelled=0 AND e.fixed_occurrence_id IS NOT NULL),0),0
 FROM active_invoice_payments p WHERE p.effective_on BETWEEN ? AND ?
 UNION ALL SELECT dueDate,amountCents,1 FROM fixed_expense_schedule
 WHERE state IN ('pending','paid') AND dueDate BETWEEN ? AND ?
 ORDER BY day`,
    from,
    through,
    from,
    through,
    from,
    through,
  );
}
export function spendingTotals(events: readonly SpendingEvent[], from: string, through: string) {
  const selected = events.filter((e) => e.day >= from && e.day <= through);
  return {
    totalSpentCents: sumCents(selected.map((e) => e.amountCents)),
    fixedCents: sumCents(selected.filter((e) => e.fixed === 1).map((e) => e.amountCents)),
  };
}
export async function readReserves(db: DatabaseReader, from: string, through: string) {
  return db.getAllAsync<ReserveRecord>(
    `SELECT cycleStart,amountCents,paidOn FROM fixed_expense_schedule
 WHERE state IN ('pending','paid') AND reserveEnabled=1 AND paymentMethod<>'credit' AND cycleStart BETWEEN ? AND ?`,
    from,
    through,
  );
}
export function availableOn(
  cash: number | null,
  day: string,
  rules: readonly FinancialCycleRule[],
  reserves: readonly ReserveRecord[],
) {
  if (cash === null || !rules.length) return cash;
  const start = resolveFinancialCycle(day, rules).start;
  return subtractCents(
    cash,
    sumCents(
      reserves
        .filter((r) => r.cycleStart === start && (!r.paidOn || r.paidOn > day))
        .map((r) => r.amountCents),
    ),
  );
}
