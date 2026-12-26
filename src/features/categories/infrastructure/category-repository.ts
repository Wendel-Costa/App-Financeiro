import type {
  DatabaseReader,
  DatabaseSession,
  TransactionConnection,
} from '../../../core/database/database';
import { normalizeCategoryName, type Category } from '../domain/category';

type CategoryRow = { id: string; name: string; archived: number };
const SELECT = 'SELECT id, name, archived FROM categories';

function toCategory(row: CategoryRow): Category {
  return { id: row.id, name: row.name, archived: row.archived === 1 };
}

async function requireCategory(db: DatabaseReader, id: string): Promise<Category> {
  const row = await db.getFirstAsync<CategoryRow>(`${SELECT} WHERE id = ?`, id);
  if (!row) throw new Error('Categoria não encontrada.');
  return toCategory(row);
}

async function checkUnique(db: DatabaseReader, key: string, exceptId?: string): Promise<void> {
  const duplicate = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM categories WHERE name_key = ?',
    key,
  );
  if (duplicate && duplicate.id !== exceptId) {
    throw new Error('Já existe uma categoria com esse nome, ativa ou arquivada.');
  }
}

async function insertCategory(db: TransactionConnection, input: string) {
  const { name, key } = normalizeCategoryName(input);
  await checkUnique(db, key);
  // UUID v4 from SQLite's random bytes; no new native dependency.
  const generated = await db.getFirstAsync<{ id: string }>(`SELECT lower(
        hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) ||
        '-' || substr('89ab', (random() & 3) + 1, 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))
      ) AS id`);
  if (!generated) throw new Error('Não foi possível gerar o identificador.');
  await db.runAsync(
    'INSERT INTO categories (id, name, name_key) VALUES (?, ?, ?)',
    generated.id,
    name,
    key,
  );
  return requireCategory(db, generated.id);
}
export async function investmentCategory(db: TransactionConnection) {
  const name = 'Investimentos';
  const { key } = normalizeCategoryName(name);
  const row = await db.getFirstAsync<CategoryRow>(SELECT + ' WHERE name_key=?', key);
  if (row?.archived)
    throw new Error('Reative a categoria Investimentos em Configurações para registrar o aporte.');
  return row ? toCategory(row) : insertCategory(db, name);
}
export class CategoryRepository {
  constructor(private readonly session: DatabaseSession) {}

  list(includeArchived = false): Promise<Category[]> {
    return this.session.read(async (db) => {
      const rows = await db.getAllAsync<CategoryRow>(
        `${SELECT} ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY archived, name_key, id`,
      );
      return rows.map(toCategory);
    });
  }

  create(input: string): Promise<Category> {
    return this.session.transaction(async (db) => {
      return insertCategory(db, input);
    });
  }

  rename(id: string, input: string): Promise<Category> {
    return this.session.transaction(async (db) => {
      await requireCategory(db, id);
      const { name, key } = normalizeCategoryName(input);
      await checkUnique(db, key, id);
      await db.runAsync('UPDATE categories SET name = ?, name_key = ? WHERE id = ?', name, key, id);
      return requireCategory(db, id);
    });
  }

  setArchived(id: string, archived: boolean): Promise<Category> {
    return this.session.transaction(async (db) => {
      await requireCategory(db, id);
      await db.runAsync('UPDATE categories SET archived = ? WHERE id = ?', archived ? 1 : 0, id);
      return requireCategory(db, id);
    });
  }
}
