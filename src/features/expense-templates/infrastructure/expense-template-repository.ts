import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import type { PaymentMethod } from '../../expenses/domain/expense';
import {
  validateTemplate,
  type ExpenseTemplate,
  type FieldMode,
  type TemplateInput,
  type DateMode,
} from '../domain/expense-template';

type Row = {
  id: string;
  name: string;
  amount_mode: FieldMode;
  amount_cents: number | null;
  category_mode: FieldMode;
  category_id: string | null;
  payment_mode: FieldMode;
  payment_method: PaymentMethod | null;
  account_mode: FieldMode;
  account_id: string | null;
  card_mode: FieldMode;
  card_id: string | null;
  description_mode: FieldMode;
  description: string | null;
  date_mode: DateMode;
  favorite: number;
  position: number;
  created_at: string;
  updated_at: string;
};
const SELECT = 'SELECT * FROM expense_templates';
function convert(row: Row): ExpenseTemplate {
  return {
    id: row.id,
    name: row.name,
    amount: { mode: row.amount_mode, value: row.amount_cents },
    category: { mode: row.category_mode, value: row.category_id },
    payment: { mode: row.payment_mode, value: row.payment_method },
    account: { mode: row.account_mode, value: row.account_id },
    card: { mode: row.card_mode, value: row.card_id },
    description: { mode: row.description_mode, value: row.description },
    dateMode: row.date_mode,
    favorite: row.favorite === 1,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export async function readTemplate(db: DatabaseReader, id: string): Promise<ExpenseTemplate> {
  const row = await db.getFirstAsync<Row>(`${SELECT} WHERE id=?`, id);
  if (!row) throw new Error('Modelo não encontrado.');
  return convert(row);
}
async function validateReferences(db: DatabaseReader, value: TemplateInput): Promise<void> {
  if (value.category.value !== null) {
    const category = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM categories WHERE id=?',
      value.category.value,
    );
    if (!category || category.archived) throw new Error('Selecione uma categoria ativa no modelo.');
  }
  if (value.card.value !== null) {
    const card = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM credit_cards WHERE id=?',
      value.card.value,
    );
    if (!card || card.archived) throw new Error('Selecione um cartão ativo no modelo.');
  }
  if (value.account.value !== null) {
    const account = await db.getFirstAsync<{ archived: number }>(
      'SELECT archived FROM accounts WHERE id=?',
      value.account.value,
    );
    if (!account || account.archived) throw new Error('Selecione uma conta ativa no modelo.');
  }
}
function params(value: TemplateInput) {
  return [
    value.name,
    value.amount.mode,
    value.amount.value,
    value.category.mode,
    value.category.value,
    value.payment.mode,
    value.payment.value,
    value.account.mode,
    value.account.value,
    value.card.mode,
    value.card.value,
    value.description.mode,
    value.description.value,
    value.dateMode,
    value.favorite ? 1 : 0,
  ] as const;
}
async function insert(db: TransactionConnection, input: TemplateInput): Promise<ExpenseTemplate> {
  const value = validateTemplate(input);
  await validateReferences(db, value);
  const generated = await db.getFirstAsync<{ id: string; position: number }>(
    `SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',(random() & 3)+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))) AS id, COALESCE(MAX(position),-1)+1 AS position FROM expense_templates`,
  );
  if (!generated) throw new Error('Identificador indisponível.');
  const now = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO expense_templates (id,name,amount_mode,amount_cents,category_mode,category_id,payment_mode,payment_method,account_mode,account_id,card_mode,card_id,description_mode,description,date_mode,favorite,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    generated.id,
    ...params(value),
    generated.position,
    now,
    now,
  );
  return readTemplate(db, generated.id);
}
export class ExpenseTemplateRepository {
  constructor(private readonly session: DatabaseSession) {}
  list(): Promise<ExpenseTemplate[]> {
    return this.session.read(async (db) =>
      (await db.getAllAsync<Row>(`${SELECT} ORDER BY position,id`)).map(convert),
    );
  }
  get(id: string): Promise<ExpenseTemplate> {
    return this.session.read((db) => readTemplate(db, id));
  }
  create(input: TemplateInput): Promise<ExpenseTemplate> {
    return this.session.transaction((db) => insert(db, input));
  }
  edit(id: string, input: TemplateInput): Promise<ExpenseTemplate> {
    return this.session.transaction(async (db) => {
      const value = validateTemplate(input);
      await readTemplate(db, id);
      await validateReferences(db, value);
      await db.runAsync(
        'UPDATE expense_templates SET name=?,amount_mode=?,amount_cents=?,category_mode=?,category_id=?,payment_mode=?,payment_method=?,account_mode=?,account_id=?,card_mode=?,card_id=?,description_mode=?,description=?,date_mode=?,favorite=?,updated_at=? WHERE id=?',
        ...params(value),
        new Date().toISOString(),
        id,
      );
      return readTemplate(db, id);
    });
  }
  remove(id: string): Promise<void> {
    return this.session.transaction(async (db) => {
      await db.runAsync('DELETE FROM expense_templates WHERE id=?', id);
    });
  }
  duplicate(id: string): Promise<ExpenseTemplate> {
    return this.session.transaction(async (db) => {
      const old = await readTemplate(db, id);
      return insert(db, { ...old, favorite: false });
    });
  }
  setFavorite(id: string, favorite: boolean): Promise<void> {
    return this.session.transaction(async (db) => {
      await readTemplate(db, id);
      await db.runAsync(
        'UPDATE expense_templates SET favorite=?,updated_at=? WHERE id=?',
        favorite ? 1 : 0,
        new Date().toISOString(),
        id,
      );
    });
  }
  move(id: string, direction: -1 | 1): Promise<void> {
    return this.session.transaction(async (db) => {
      const rows = await db.getAllAsync<{ id: string; position: number }>(
        'SELECT id,position FROM expense_templates ORDER BY position,id',
      );
      const index = rows.findIndex((row) => row.id === id);
      const current = rows[index];
      const target = rows[index + direction];
      if (!current) throw new Error('Modelo não encontrado.');
      if (!target) return;
      const now = new Date().toISOString();
      await db.runAsync(
        'UPDATE expense_templates SET position=?,updated_at=? WHERE id=?',
        target.position,
        now,
        current.id,
      );
      await db.runAsync(
        'UPDATE expense_templates SET position=?,updated_at=? WHERE id=?',
        current.position,
        now,
        target.id,
      );
    });
  }
}
