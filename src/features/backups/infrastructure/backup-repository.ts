import {
  MIGRATIONS,
  SCHEMA_VERSION,
  type DatabaseReader,
  type DatabaseSession,
} from '../../../core/database/database';
import { createBackupDocument, type BackupDocument, type BackupRow } from '../domain/backup';
import {
  BACKUP_SCHEMA,
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLES,
  type BackupTable,
} from '../domain/backup-schema';

export async function verifySchema(db: DatabaseReader) {
  if (SCHEMA_VERSION !== BACKUP_SCHEMA_VERSION)
    throw new Error('A versão do banco exige atualização do formato de backup.');
  const applied = await db.getAllAsync<{ version: number; name: string }>(
    'SELECT version, name FROM schema_migrations ORDER BY version',
  );
  if (
    applied.length !== MIGRATIONS.length ||
    applied.some(
      (row, index) =>
        row.version !== MIGRATIONS[index]?.version || row.name !== MIGRATIONS[index]?.name,
    )
  )
    throw new Error('Histórico de migrações incompatível com o backup.');

  // Fail closed rather than silently leaving a newly introduced table or column out.
  const actual = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name<>'schema_migrations' ORDER BY name",
  );
  const names = actual.map((row) => row.name);
  if (
    names.length !== BACKUP_TABLES.length ||
    BACKUP_TABLES.some((table) => !names.includes(table))
  )
    throw new Error('Tabelas do banco incompatíveis com o backup.');
  const columns = await db.getAllAsync<{
    tableName: string;
    name: string;
    type: string;
    required: number;
    pk: number;
  }>(
    `SELECT m.name AS tableName,p.name,p.type,p."notnull" AS required,p.pk
     FROM sqlite_schema m JOIN pragma_table_info(m.name) p
     WHERE m.type='table' AND m.name NOT GLOB 'sqlite_*' AND m.name<>'schema_migrations'`,
  );
  for (const table of BACKUP_TABLES) {
    const expected = Object.entries(BACKUP_SCHEMA[table]);
    const found = columns.filter((column) => column.tableName === table);
    if (
      found.length !== expected.length ||
      expected.some(
        ([name, type]) =>
          !found.some(
            (column) =>
              column.name === name &&
              column.type.toLowerCase() + (column.required || column.pk ? '' : '?') === type,
          ),
      )
    )
      throw new Error('Colunas do banco incompatíveis com o backup.');
  }
}

/** Requires an already-held snapshot or transaction. Never nests session work. */
export async function readBackup(
  db: DatabaseReader,
  appVersion: string,
  now = new Date(),
): Promise<BackupDocument> {
  await verifySchema(db);
  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const table of BACKUP_TABLES) {
    const key = table === 'settings' ? 'key' : 'id';
    tables[table] = await db.getAllAsync<BackupRow>(`SELECT * FROM "${table}" ORDER BY "${key}"`);
  }
  const sequences = await db.getAllAsync<{ name: string; seq: number }>(
    'SELECT name, seq FROM sqlite_sequence ORDER BY name',
  );
  if (sequences.length > 1 || sequences.some((row) => row.name !== 'investment_allocations'))
    throw new Error('Sequências do banco incompatíveis com o backup.');
  const sequence = sequences.length ? sequences[0]?.seq : null;
  if (sequence === undefined || (sequences.length && typeof sequence !== 'number'))
    throw new Error('Sequência SQLite inválida.');
  return createBackupDocument(tables, sequence, appVersion, now);
}

export class BackupRepository {
  constructor(private readonly session: DatabaseSession) {}

  /** No reconciliation or writes: export exactly what was committed at the snapshot. */
  create(appVersion: string, now?: Date): Promise<BackupDocument> {
    return this.session.readSnapshot((db) => readBackup(db, appVersion, now));
  }
}
