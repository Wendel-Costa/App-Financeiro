import { usedCredit } from '../../credit-invoices/infrastructure/credit-invoice-repository';
import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import {
  cardNameKey,
  validateCreditCard,
  type CreditCard,
  type CreditCardInput,
} from '../domain/credit-card';

type Row = {
  id: string;
  name: string;
  account_id: string;
  payment_account_id: string;
  limit_cents: number;
  closing_day: number;
  due_day: number;
  closing_inclusive: number;
  auto_pay: number;
  color: string | null;
  archived: number;
  created_at: string;
  updated_at: string;
};
function toCard(row: Row): CreditCard {
  return {
    id: row.id,
    name: row.name,
    accountId: row.account_id,
    paymentAccountId: row.payment_account_id,
    limitCents: row.limit_cents,
    closingDay: row.closing_day,
    dueDay: row.due_day,
    closingInclusive: row.closing_inclusive === 1,
    autoPay: row.auto_pay === 1,
    color: row.color,
    archived: row.archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export async function readCard(db: DatabaseReader, id: string): Promise<CreditCard> {
  const row = await db.getFirstAsync<Row>('SELECT * FROM credit_cards WHERE id=?', id);
  if (!row) throw new Error('Cartão não encontrado.');
  return toCard(row);
}
async function checkName(db: DatabaseReader, value: CreditCardInput, exceptId?: string) {
  const duplicate = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM credit_cards WHERE name_key=?',
    cardNameKey(value.name),
  );
  if (duplicate && duplicate.id !== exceptId)
    throw new Error('Já existe um cartão com esse nome, ativo ou arquivado.');
}
async function checkAccounts(db: DatabaseReader, value: CreditCardInput, previous?: CreditCard) {
  for (const [id, oldId] of [
    [value.accountId, previous?.accountId],
    [value.paymentAccountId, previous?.paymentAccountId],
  ] as const) {
    const account = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM accounts WHERE id=?',
      id,
    );
    if (!account || (account.archived && id !== oldId)) throw new Error('Selecione contas ativas.');
  }
}
function params(value: CreditCardInput) {
  return [
    value.name,
    cardNameKey(value.name),
    value.accountId,
    value.paymentAccountId,
    value.limitCents,
    value.closingDay,
    value.dueDay,
    value.closingInclusive ? 1 : 0,
    value.autoPay ? 1 : 0,
    value.color,
  ] as const;
}
export async function readCards(
  db: DatabaseReader,
  includeArchived = false,
): Promise<CreditCard[]> {
  return (
    await db.getAllAsync<Row>(
      `SELECT * FROM credit_cards ${includeArchived ? '' : 'WHERE archived=0'} ORDER BY archived,name_key,id`,
    )
  ).map(toCard);
}
export class CreditCardRepository {
  constructor(private readonly session: DatabaseSession) {}
  list(includeArchived = false): Promise<CreditCard[]> {
    return this.session.read((db) => readCards(db, includeArchived));
  }
  get(id: string): Promise<CreditCard> {
    return this.session.read((db) => readCard(db, id));
  }
  create(input: CreditCardInput): Promise<CreditCard> {
    return this.session.transaction(async (db) => {
      const value = validateCreditCard(input);
      await checkName(db, value);
      await checkAccounts(db, value);
      const generated = await db.getFirstAsync<{ id: string }>(
        `SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id`,
      );
      if (!generated) throw new Error('Identificador indisponível.');
      const now = new Date().toISOString();
      await db.runAsync(
        'INSERT INTO credit_cards (id,name,name_key,account_id,payment_account_id,limit_cents,closing_day,due_day,closing_inclusive,auto_pay,color,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        generated.id,
        ...params(value),
        now,
        now,
      );
      return readCard(db, generated.id);
    });
  }
  edit(id: string, input: CreditCardInput): Promise<CreditCard> {
    return this.session.transaction(async (db) => {
      const previous = await readCard(db, id);
      const value = validateCreditCard(input);
      await checkName(db, value, id);
      await checkAccounts(db, value, previous);
      const used = await usedCredit(db, id);
      if (value.limitCents < used)
        throw new Error('O limite total não pode ser menor que o valor comprometido.');
      if (
        used > 0 &&
        (value.closingDay !== previous.closingDay ||
          value.dueDay !== previous.dueDay ||
          value.closingInclusive !== previous.closingInclusive)
      )
        throw new Error(
          'O calendário do cartão só pode ser alterado quando não houver compras pendentes.',
        );
      await db.runAsync(
        'UPDATE credit_cards SET name=?,name_key=?,account_id=?,payment_account_id=?,limit_cents=?,closing_day=?,due_day=?,closing_inclusive=?,auto_pay=?,color=?,updated_at=? WHERE id=?',
        ...params(value),
        new Date().toISOString(),
        id,
      );
      return readCard(db, id);
    });
  }
  setArchived(id: string, archived: boolean): Promise<CreditCard> {
    return this.session.transaction(async (db) => {
      const card = await readCard(db, id);
      if (!archived) await checkAccounts(db, card);
      await db.runAsync(
        'UPDATE credit_cards SET archived=?,updated_at=? WHERE id=?',
        archived ? 1 : 0,
        new Date().toISOString(),
        id,
      );
      return readCard(db, id);
    });
  }
}
