import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { creditLimit, type CreditLimit } from '../domain/credit-limit';

type Row = { id: string; limit_cents: number; used_cents: number };
/** Shared debt/limit query. Optional date restricts effective purchases and settlements. */
export async function readCreditLimits(
  db: DatabaseReader,
  exceptExpenseId: string | null = null,
  through?: string,
): Promise<CreditLimit[]> {
  const date = through ? parseFinancialDate(through) : null;
  const rows = await db.getAllAsync<Row>(
    `SELECT c.id,c.limit_cents,COALESCE(SUM(e.amount_cents),0) AS used_cents
    FROM credit_cards c LEFT JOIN credit_invoices i ON i.card_id=c.id AND (i.paid_on IS NULL OR (? IS NOT NULL AND i.paid_on>?))
    LEFT JOIN expenses e ON e.invoice_id=i.id AND e.cancelled=0 AND (? IS NULL OR e.id<>?) AND (? IS NULL OR e.date<=?)
    GROUP BY c.id,c.limit_cents ORDER BY c.id`,
    date,
    date,
    exceptExpenseId,
    exceptExpenseId,
    date,
    date,
  );
  return rows.map((row) => creditLimit(row.id, row.limit_cents, row.used_cents));
}
export class CreditLimitRepository {
  constructor(private readonly session: DatabaseSession) {}
  /** Exclude the expense under edit so its old commitment is not counted twice. */
  list(exceptExpenseId: string | null = null): Promise<CreditLimit[]> {
    return this.session.read((db) => readCreditLimits(db, exceptExpenseId));
  }
}
