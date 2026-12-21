import type { DatabaseSession } from '../../../core/database/database';
import { creditLimit, type CreditLimit } from '../domain/credit-limit';

type Row = { id: string; limit_cents: number; used_cents: number };
export class CreditLimitRepository {
  constructor(private readonly session: DatabaseSession) {}
  /** Exclude the expense under edit so its old commitment is not counted twice. */
  list(exceptExpenseId: string | null = null): Promise<CreditLimit[]> {
    return this.session.read(async (db) => {
      const rows = await db.getAllAsync<Row>(
        `SELECT c.id,c.limit_cents,COALESCE(SUM(e.amount_cents),0) AS used_cents
        FROM credit_cards c LEFT JOIN credit_invoices i ON i.card_id=c.id AND i.paid_on IS NULL
        LEFT JOIN expenses e ON e.invoice_id=i.id AND e.cancelled=0 AND (? IS NULL OR e.id<>?)
        GROUP BY c.id,c.limit_cents ORDER BY c.id`,
        exceptExpenseId,
        exceptExpenseId,
      );
      return rows.map((row) => creditLimit(row.id, row.limit_cents, row.used_cents));
    });
  }
}
