import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { parseFinancialDate } from '../../../core/dates/dates';
import { requireNonNegativeCents, sumCents } from '../../../core/money/money';
import type { CreditCard } from '../../credit-cards/domain/credit-card';
import {
  resolveCreditCycle,
  type CreditInvoice,
  type InvoiceLine,
  type InvoiceSummary,
} from '../domain/credit-cycle';

type Row = {
  id: string;
  card_id: string;
  start_date: string;
  end_exclusive: string;
  closing_date: string;
  due_date: string;
  paid_on: string | null;
};
const columns = 'i.id,i.card_id,i.start_date,i.end_exclusive,i.closing_date,i.due_date,i.paid_on';
function toInvoice(r: Row): CreditInvoice {
  return {
    id: r.id,
    cardId: r.card_id,
    start: parseFinancialDate(r.start_date),
    endExclusive: parseFinancialDate(r.end_exclusive),
    closingDate: parseFinancialDate(r.closing_date),
    dueDate: parseFinancialDate(r.due_date),
    paidOn: r.paid_on === null ? null : parseFinancialDate(r.paid_on),
  };
}
export async function readInvoice(db: DatabaseReader, id: string): Promise<CreditInvoice> {
  const row = await db.getFirstAsync<Row>(
    `SELECT ${columns} FROM credit_invoices i WHERE i.id=?`,
    id,
  );
  if (!row) throw new Error('Fatura não encontrada.');
  return toInvoice(row);
}
export async function assertInvoiceUnpaid(db: DatabaseReader, invoiceId: string): Promise<void> {
  if ((await readInvoice(db, invoiceId)).paidOn !== null)
    throw new Error('Compras de faturas pagas exigem correção do pagamento.');
}
export async function usedCredit(
  db: DatabaseReader,
  cardId: string,
  exceptExpenseId: string | null = null,
): Promise<number> {
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(e.amount_cents),0) AS total FROM expenses e JOIN credit_invoices i ON i.id=e.invoice_id
    WHERE i.card_id=? AND i.paid_on IS NULL AND e.cancelled=0 AND (? IS NULL OR e.id<>?)`,
    cardId,
    exceptExpenseId,
    exceptExpenseId,
  );
  return requireNonNegativeCents(row?.total ?? 0);
}
/** Called only inside the same transaction as the purchase. Existing snapshots are immutable. */
export async function assignInvoice(
  db: TransactionConnection,
  card: CreditCard,
  date: string,
): Promise<CreditInvoice> {
  const cycle = resolveCreditCycle(date, card);
  // A paid historical interval is never reopened, even after a calendar change.
  const paid = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM credit_invoices WHERE card_id=? AND paid_on IS NOT NULL AND start_date<=? AND end_exclusive>?',
    card.id,
    date,
    date,
  );
  if (paid) throw new Error('A data pertence a uma fatura já paga.');
  const existing = await db.getFirstAsync<Row>(
    `SELECT ${columns} FROM credit_invoices i WHERE card_id=? AND start_date=? AND end_exclusive=? AND closing_date=? AND due_date=?`,
    card.id,
    cycle.start,
    cycle.endExclusive,
    cycle.closingDate,
    cycle.dueDate,
  );
  if (existing) {
    if (existing.paid_on !== null) throw new Error('A data pertence a uma fatura já paga.');
    return toInvoice(existing);
  }
  const generated = await db.getFirstAsync<{ id: string }>(
    "SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id",
  );
  if (!generated) throw new Error('Identificador de fatura indisponível.');
  await db.runAsync(
    'INSERT INTO credit_invoices (id,card_id,start_date,end_exclusive,closing_date,due_date,created_at) VALUES (?,?,?,?,?,?,?)',
    generated.id,
    card.id,
    cycle.start,
    cycle.endExclusive,
    cycle.closingDate,
    cycle.dueDate,
    new Date().toISOString(),
  );
  return readInvoice(db, generated.id);
}
/** One amount per invoice, optionally restricted to realized purchases through a civil date. */
export async function readInvoiceSummaries(
  db: DatabaseReader,
  through?: string,
): Promise<InvoiceLine[]> {
  const date = through ? parseFinancialDate(through) : null;
  const rows = await db.getAllAsync<Row & { total: number }>(
    `SELECT ${columns},SUM(e.amount_cents) AS total FROM credit_invoices i
     JOIN expenses e ON e.invoice_id=i.id AND e.cancelled=0 AND (? IS NULL OR e.date<=?)
     GROUP BY i.id ORDER BY i.due_date,i.id`,
    date,
    date,
  );
  return rows.map((row) => ({
    ...toInvoice(row),
    totalCents: requireNonNegativeCents(row.total),
  }));
}
export class CreditInvoiceRepository {
  constructor(private readonly session: DatabaseSession) {}
  get(id: string): Promise<CreditInvoice> {
    return this.session.read((db) => readInvoice(db, id));
  }
  summaries(): Promise<InvoiceLine[]> {
    return this.session.read((db) => readInvoiceSummaries(db));
  }
  async details(id: string): Promise<InvoiceSummary> {
    const [invoice] = await this.load(null, id);
    if (!invoice) throw new Error('Esta fatura não tem mais compras ativas.');
    return invoice;
  }
  list(cardId: string | null = null): Promise<InvoiceSummary[]> {
    return this.load(cardId, null);
  }
  private load(cardId: string | null, invoiceId: string | null): Promise<InvoiceSummary[]> {
    return this.session.read(async (db) => {
      type PurchaseRow = Row & {
        purchase_id: string;
        purchase_date: string;
        purchase_name: string;
        purchase_kind: 'expense' | 'investment';
        category_id: string;
        amount_cents: number;
      };
      const rows = await db.getAllAsync<PurchaseRow>(
        `SELECT ${columns},e.id AS purchase_id,e.date AS purchase_date,e.name AS purchase_name,e.kind AS purchase_kind,e.category_id,e.amount_cents
        FROM credit_invoices i JOIN expenses e ON e.invoice_id=i.id AND e.cancelled=0
        WHERE ${invoiceId !== null ? 'i.id=?' : cardId !== null ? 'i.card_id=?' : '1=1'} ORDER BY i.closing_date DESC,i.id,e.date DESC,e.created_at DESC,e.id`,
        ...(invoiceId !== null ? [invoiceId] : cardId !== null ? [cardId] : []),
      );
      const invoices = new Map<string, InvoiceSummary>();
      for (const row of rows) {
        let invoice = invoices.get(row.id);
        if (!invoice) {
          invoice = { ...toInvoice(row), totalCents: 0, purchases: [] };
          invoices.set(row.id, invoice);
        }
        invoice.purchases.push({
          id: row.purchase_id,
          date: row.purchase_date,
          name: row.purchase_name,
          kind: row.purchase_kind,
          categoryId: row.category_id,
          amountCents: row.amount_cents,
        });
      }
      return [...invoices.values()].map((invoice) => ({
        ...invoice,
        totalCents: sumCents(invoice.purchases.map((p) => p.amountCents)),
      }));
    });
  }
}
