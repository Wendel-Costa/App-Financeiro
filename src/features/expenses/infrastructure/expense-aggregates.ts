import type { DatabaseReader } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { requirePositiveCents } from '../../../core/money/money';
import { PAYMENT_METHODS, type ExpenseKind, type PaymentMethod } from '../domain/expense';

export type ConsumptionCategory = Readonly<{ id: string; name: string; amountCents: number }>;
export type PaymentTotals = Readonly<{
  method: PaymentMethod;
  consumptionCents: number;
  contributionCents: number;
}>;

/** Purchase date, not invoice settlement. Archived categories retain their identity.
 * Shared by Home and reports; neither investment principal nor cancelled purchases enter consumption. */
export async function readConsumptionCategories(
  db: DatabaseReader,
  from: string,
  through: string,
): Promise<ConsumptionCategory[]> {
  const rows = await db.getAllAsync<ConsumptionCategory>(
    `SELECT c.id,c.name,SUM(e.amount_cents) AS amountCents
     FROM expenses e JOIN categories c ON c.id=e.category_id
     WHERE e.cancelled=0 AND e.kind='expense' AND e.date BETWEEN ? AND ?
     GROUP BY c.id,c.name ORDER BY amountCents DESC,c.name,c.id`,
    parseFinancialDate(from),
    parseFinancialDate(through),
  );
  return rows.map((row) => ({ ...row, amountCents: requirePositiveCents(row.amountCents) }));
}

/** One row per supported purchase payment method, including zeros; no payment
 * method is inferred for income, redemptions or invoice cash settlements. */
export async function readPurchasePaymentTotals(
  db: DatabaseReader,
  from: string,
  through: string,
): Promise<PaymentTotals[]> {
  const rows = await db.getAllAsync<{
    method: PaymentMethod;
    kind: ExpenseKind;
    amountCents: number;
  }>(
    `SELECT payment_method AS method,kind,SUM(amount_cents) AS amountCents
     FROM expenses WHERE cancelled=0 AND date BETWEEN ? AND ?
     GROUP BY payment_method,kind`,
    parseFinancialDate(from),
    parseFinancialDate(through),
  );
  const result = new Map(
    PAYMENT_METHODS.map((method) => [
      method,
      { method, consumptionCents: 0, contributionCents: 0 },
    ]),
  );
  for (const row of rows) {
    const item = result.get(row.method);
    if (!item) throw new Error('Forma de pagamento inválida no relatório.');
    const amount = requirePositiveCents(row.amountCents);
    if (row.kind === 'expense') item.consumptionCents = amount;
    else if (row.kind === 'investment') item.contributionCents = amount;
    else throw new Error('Tipo de compra inválido no relatório.');
  }
  return [...result.values()];
}
