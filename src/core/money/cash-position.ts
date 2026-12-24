import type { DatabaseReader } from '../database/database';
import { parseFinancialDate } from '../dates/dates';
import { sumCents } from './money';

// Real cash includes non-credit expenses, redemptions and the latest effective payment of each invoice.
// Redemptions return principal; they never enter income or reduce gross outflows.
export async function readCashPosition(db: DatabaseReader, today: string, cycleStart?: string) {
  const end = parseFinancialDate(today);
  const opening = await db.getFirstAsync<{ start_date: string; amount_cents: number }>(
    'SELECT start_date,amount_cents FROM opening_balance WHERE id=1 AND start_date<=?',
    end,
  );
  const start = opening?.start_date ?? cycleStart;
  if (!start) return { cashCents: null, outflowsCents: 0 };
  const rows = await db.getAllAsync<{ day: string; amount: number }>(
    `SELECT date AS day,amount_cents AS amount FROM income WHERE cancelled=0 AND date BETWEEN ? AND ?
    UNION ALL SELECT date,-amount_cents FROM expenses WHERE cancelled=0 AND payment_method<>'credit' AND date BETWEEN ? AND ?
    UNION ALL SELECT effective_on,-amount_cents FROM active_invoice_payments WHERE effective_on BETWEEN ? AND ?
    UNION ALL SELECT date,amount_cents FROM investment_redemptions WHERE cancelled=0 AND date BETWEEN ? AND ?`,
    start,
    end,
    start,
    end,
    start,
    end,
    start,
    end,
  );
  return {
    cashCents: opening ? sumCents([opening.amount_cents, ...rows.map((row) => row.amount)]) : null,
    outflowsCents: sumCents(
      rows
        .filter((row) => row.amount < 0 && row.day >= (cycleStart ?? start))
        .map((row) => -row.amount),
    ),
  };
}
