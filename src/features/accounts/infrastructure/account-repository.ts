import type { DatabaseReader, DatabaseSession } from '../../../core/database/database';
import { normalizeAccountName, type Account } from '../domain/account';

type AccountRow = { id: string; name: string; archived: number };
const SELECT = 'SELECT id, name, archived FROM accounts';

function toAccount(row: AccountRow): Account {
  return { id: row.id, name: row.name, archived: row.archived === 1 };
}

async function requireAccount(db: DatabaseReader, id: string): Promise<Account> {
  const row = await db.getFirstAsync<AccountRow>(`${SELECT} WHERE id = ?`, id);
  if (!row) throw new Error('Conta não encontrada.');
  return toAccount(row);
}

async function checkUnique(db: DatabaseReader, key: string, exceptId?: string): Promise<void> {
  const duplicate = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM accounts WHERE name_key = ?',
    key,
  );
  if (duplicate && duplicate.id !== exceptId) {
    throw new Error('Já existe uma conta com esse nome, ativa ou arquivada.');
  }
}

export class AccountRepository {
  constructor(private readonly session: DatabaseSession) {}

  list(includeArchived = false): Promise<Account[]> {
    return this.session.read(async (db) => {
      const rows = await db.getAllAsync<AccountRow>(
        `${SELECT} ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY archived, name_key, id`,
      );
      return rows.map(toAccount);
    });
  }

  create(input: string): Promise<Account> {
    return this.session.transaction(async (db) => {
      const { name, key } = normalizeAccountName(input);
      await checkUnique(db, key);
      // UUID v4 from SQLite's random bytes; no new native dependency.
      const generated = await db.getFirstAsync<{ id: string }>(`SELECT lower(
        hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) ||
        '-' || substr('89ab', (random() & 3) + 1, 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))
      ) AS id`);
      if (!generated) throw new Error('Não foi possível gerar o identificador.');
      await db.runAsync(
        'INSERT INTO accounts (id, name, name_key) VALUES (?, ?, ?)',
        generated.id,
        name,
        key,
      );
      return requireAccount(db, generated.id);
    });
  }

  rename(id: string, input: string): Promise<Account> {
    return this.session.transaction(async (db) => {
      await requireAccount(db, id);
      const { name, key } = normalizeAccountName(input);
      await checkUnique(db, key, id);
      await db.runAsync('UPDATE accounts SET name = ?, name_key = ? WHERE id = ?', name, key, id);
      return requireAccount(db, id);
    });
  }

  setArchived(id: string, archived: boolean): Promise<Account> {
    return this.session.transaction(async (db) => {
      await requireAccount(db, id);
      await db.runAsync('UPDATE accounts SET archived = ? WHERE id = ?', archived ? 1 : 0, id);
      return requireAccount(db, id);
    });
  }
}
