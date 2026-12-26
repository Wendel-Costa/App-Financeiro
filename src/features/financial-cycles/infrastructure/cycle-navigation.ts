import type { DatabaseSession } from '../../../core/database/database';
import { addDays, addMonths, dateInMonth, getDateParts } from '../../../core/dates/dates';
import type { FixedExpenseRevision } from '../../fixed-expenses/domain/fixed-expense';
import type { FinancialCycle } from '../domain/financial-cycle';

const sources = {
  expenses: "SELECT date AS day FROM expenses WHERE cancelled=0 AND payment_method<>'credit'",
  fixed: "SELECT dueDate AS day FROM fixed_expense_schedule WHERE state IN ('pending','paid')",
  report: `SELECT date AS day FROM expenses WHERE cancelled=0
 UNION ALL SELECT date FROM income WHERE cancelled=0
 UNION ALL SELECT date FROM investment_redemptions WHERE cancelled=0
 UNION ALL SELECT effective_on FROM active_invoice_payments
 UNION ALL SELECT start_date FROM opening_balance
 UNION ALL SELECT dueDate FROM fixed_expense_schedule WHERE state IN ('pending','paid')`,
};
export type Neighbors = { previous: string | null; next: string | null; present: number };

// Find actual dates, not offsets. This also handles short transition cycles.
export async function cycleNeighbors(
  session: DatabaseSession,
  scope: keyof typeof sources,
  cycle: FinancialCycle,
  today: string,
  recurring: readonly FixedExpenseRevision[] = [],
): Promise<Neighbors> {
  return session.read(async (db) => {
    const result = await db.getFirstAsync<Neighbors>(
      `SELECT MAX(CASE WHEN day<? THEN day END) AS previous,
 MIN(CASE WHEN day>=? THEN day END) AS next,
 COUNT(CASE WHEN day>=? AND day<? THEN 1 END) AS present
 FROM (${sources[scope]})`,
      cycle.start,
      cycle.endExclusive,
      cycle.start,
      cycle.endExclusive,
    );
    if (!result) throw new Error('Não foi possível localizar os ciclos.');
    if (scope !== 'fixed') return { ...result };
    if (today === '9999-12-31') return { ...result };
    // Project only due dates, without creating occurrences or touching balances.
    const blocked = new Set(
      (
        await db.getAllAsync<{ k: string }>(
          "SELECT fixedExpenseId||month AS k FROM fixed_expense_schedule WHERE state IN ('paid','cancelled') OR adjusted=1 OR manualOnly=1",
        )
      ).map((row) => row.k),
    );
    for (const item of recurring) {
      if (item.state !== 'active') continue;
      for (const forward of [true, false]) {
        if (!forward && cycle.start === '0001-01-01') continue;
        const start = item.startDate > today ? item.startDate : addDays(today, 1);
        const lower = forward && cycle.endExclusive > start ? cycle.endExclusive : start;
        let upper = forward ? '9999-12-31' : addDays(cycle.start, -1);
        if (item.endDate && item.endDate < upper) upper = item.endDate;
        if (upper < lower) continue;
        const { year, month } = getDateParts(forward ? lower : upper);
        let day: string = dateInMonth(year, month, item.billingDay);
        while (forward ? day <= upper : day >= lower) {
          if (day >= lower && day <= upper && !blocked.has(item.id + day.slice(0, 7))) {
            if (forward && (!result.next || day < result.next)) result.next = day;
            if (!forward && (!result.previous || day > result.previous)) result.previous = day;
            break;
          }
          if (forward && day.startsWith('9999-12')) break;
          day = addMonths(day, forward ? 1 : -1, item.billingDay);
        }
      }
    }
    return result;
  });
}
