import type { DatabaseReader } from '../database/database';
import { parseFinancialDate } from '../dates/dates';
import { requirePositiveCents, sumCents, subtractCents } from './money';

export type MovementKind =
  | 'salary'
  | 'otherIncome'
  | 'cashConsumption'
  | 'cashContribution'
  | 'creditConsumption'
  | 'creditContribution'
  | 'invoicePayment'
  | 'redemption';
export type FinancialMovement = Readonly<{ day: string; kind: MovementKind; amountCents: number }>;

export async function readFinancialMovements(db: DatabaseReader, from: string, through: string) {
  const start = parseFinancialDate(from);
  const end = parseFinancialDate(through);
  if (start > end) return [];
  return db.getAllAsync<FinancialMovement>(
    `SELECT date AS day,CASE WHEN kind='salary' THEN 'salary' ELSE 'otherIncome' END AS kind,
      amount_cents AS amountCents FROM income WHERE cancelled=0 AND date BETWEEN ? AND ?
    UNION ALL SELECT date,
      CASE WHEN payment_method='credit' THEN
        CASE WHEN kind='investment' THEN 'creditContribution' ELSE 'creditConsumption' END
      ELSE CASE WHEN kind='investment' THEN 'cashContribution' ELSE 'cashConsumption' END END,
      amount_cents FROM expenses WHERE cancelled=0 AND date BETWEEN ? AND ?
    UNION ALL SELECT effective_on,'invoicePayment',amount_cents FROM active_invoice_payments
      WHERE effective_on BETWEEN ? AND ?
    UNION ALL SELECT date,'redemption',amount_cents FROM investment_redemptions
      WHERE cancelled=0 AND date BETWEEN ? AND ?`,
    start,
    end,
    start,
    end,
    start,
    end,
    start,
    end,
  );
}

/** Each record belongs to exactly one bucket, independent of its effect on cash. */
export function summarizeMovements(rows: readonly FinancialMovement[]) {
  const totals: Record<MovementKind, number> = {
    salary: 0,
    otherIncome: 0,
    cashConsumption: 0,
    cashContribution: 0,
    creditConsumption: 0,
    creditContribution: 0,
    invoicePayment: 0,
    redemption: 0,
  };
  for (const row of rows) {
    requirePositiveCents(row.amountCents);
    totals[row.kind] = sumCents([totals[row.kind], row.amountCents]);
  }
  const incomeCents = sumCents([totals.salary, totals.otherIncome]);
  const outflowsCents = sumCents([
    totals.cashConsumption,
    totals.cashContribution,
    totals.invoicePayment,
  ]);
  return {
    salaryCents: totals.salary,
    otherIncomeCents: totals.otherIncome,
    incomeCents,
    cashConsumptionCents: totals.cashConsumption,
    creditConsumptionCents: totals.creditConsumption,
    consumptionCents: sumCents([totals.cashConsumption, totals.creditConsumption]),
    cashContributionCents: totals.cashContribution,
    creditContributionCents: totals.creditContribution,
    contributionCents: sumCents([totals.cashContribution, totals.creditContribution]),
    invoicePaymentCents: totals.invoicePayment,
    redemptionCents: totals.redemption,
    outflowsCents,
    cashChangeCents: subtractCents(sumCents([incomeCents, totals.redemption]), outflowsCents),
  };
}

// A credit purchase affects the cash spending metric only when its invoice is paid.
export function cycleSpending(flows: ReturnType<typeof summarizeMovements>) {
  return sumCents([flows.cashConsumptionCents, flows.invoicePaymentCents]);
}
