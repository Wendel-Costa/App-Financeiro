import {
  DatabaseSession,
  initializeDatabase,
  MIGRATIONS,
  type DatabaseConnection,
  type TransactionConnection,
} from '../../../core/database/database';
import { serializeBackup, type BackupDocument } from '../domain/backup';
import { BACKUP_SCHEMA, BACKUP_TABLES } from '../domain/backup-schema';
import {
  BackupValidationError,
  assertRestoreTextSize,
  parseBackup,
  summarizeBackup,
} from '../domain/restore';
import { readBackup, verifySchema } from './backup-repository';
import { validateRestoredIntegrity } from './restore-integrity';

type Trigger = { name: string; sql: string };
const TRIGGERS: readonly Trigger[] = MIGRATIONS.flatMap((migration) =>
  migration.statements.flatMap((sql) => {
    const name = /^CREATE TRIGGER (\w+)\b/.exec(sql)?.[1];
    return name ? [{ name, sql }] : [];
  }),
);
const normalized = (sql: string) => sql.trim().replace(/;$/, '');

async function verifyTriggers(db: TransactionConnection) {
  const actual = await db.getAllAsync<Trigger>(
    "SELECT name,sql FROM sqlite_schema WHERE type='trigger'",
  );
  if (
    actual.length !== TRIGGERS.length ||
    TRIGGERS.some(
      ({ name, sql }) =>
        !actual.some((row) => row.name === name && normalized(row.sql) === normalized(sql)),
    )
  )
    throw new Error('Proteções do banco incompatíveis com a restauração.');
}

function compareContents(document: BackupDocument, restored: BackupDocument) {
  if (document.sequences.investment_allocations !== restored.sequences.investment_allocations)
    throw new Error('Sequência restaurada divergente.');
  for (const table of BACKUP_TABLES) {
    const key = table === 'settings' ? 'key' : 'id';
    const actual = new Map(restored.tables[table].map((row) => [row[key], JSON.stringify(row)]));
    if (
      document.tables[table].length !== actual.size ||
      document.tables[table].some((row) => actual.get(row[key]) !== JSON.stringify(row))
    )
      throw new Error('Conteúdo restaurado divergente.');
  }
}

/** Only runs inside the caller's transaction. Historical rows cannot be replayed
 * through ordinary write triggers: that would recalculate current state and lose
 * cancellations/revisions. Temporarily suspend only the exact trusted triggers;
 * constraints, unique indexes and foreign keys stay enabled. DDL rolls back too. */
async function replaceContents(db: TransactionConnection, document: BackupDocument) {
  await verifySchema(db);
  await verifyTriggers(db);
  const fk = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
  if (fk?.foreign_keys !== 1) throw new Error('Integridade referencial indisponível.');
  for (const trigger of TRIGGERS) await db.execAsync(`DROP TRIGGER "${trigger.name}"`);
  for (const table of [...BACKUP_TABLES].reverse()) await db.execAsync(`DELETE FROM "${table}"`);
  for (const table of BACKUP_TABLES) {
    const columns = Object.keys(BACKUP_SCHEMA[table]);
    const quoted = columns.map((column) => `"${column}"`).join(',');
    const sql = `INSERT INTO "${table}" (${quoted}) VALUES (${columns.map(() => '?').join(',')})`;
    for (const row of document.tables[table]) {
      const params = columns.map((column) => {
        const value = row[column];
        if (value === undefined) throw new Error('Coluna ausente.');
        return value;
      });
      await db.runAsync(sql, ...params);
    }
  }
  await db.runAsync("DELETE FROM sqlite_sequence WHERE name='investment_allocations'");
  if (document.sequences.investment_allocations !== null)
    await db.runAsync(
      'INSERT INTO sqlite_sequence (name,seq) VALUES (?,?)',
      'investment_allocations',
      document.sequences.investment_allocations,
    );
  for (const trigger of TRIGGERS) await db.execAsync(trigger.sql);
  await verifyTriggers(db);
  await validateRestoredIntegrity(db);
  compareContents(
    document,
    await readBackup(db, document.appVersion, new Date(document.exportedAt)),
  );
}

export type PreparedRestore = Readonly<{
  document: BackupDocument;
  summary: ReturnType<typeof summarizeBackup>;
}>;

/** The temporary SQLite opened by the caller is isolated from the live database. */
export async function prepareRestore(
  text: string,
  createTemporary: () => Promise<DatabaseConnection>,
): Promise<PreparedRestore> {
  const document = parseBackup(text);
  assertRestoreTextSize(serializeBackup(document));
  const connection = await createTemporary();
  const temp = new DatabaseSession(connection);
  try {
    await initializeDatabase(connection);
    try {
      await temp.transaction((db) => replaceContents(db, document));
    } catch (error) {
      if (error instanceof BackupValidationError) throw error;
      throw new BackupValidationError(
        'O conteúdo do backup viola as restrições ou vínculos do banco de dados.',
      );
    }
  } finally {
    await temp.close();
  }
  return { document, summary: summarizeBackup(document) };
}

export class RestoreRepository {
  constructor(private readonly session: DatabaseSession) {}

  /** The original snapshot and safety-file verification precede any destructive
   * operation while the live write queue is locked. Failure rolls back everything
   * in SQLite; a completed safety file is deliberately retained outside SQLite. */
  restore(
    prepared: PreparedRestore,
    appVersion: string,
    saveSafety: (backup: BackupDocument) => Promise<void>,
  ): Promise<void> {
    const document = parseBackup(serializeBackup(prepared.document));
    return this.session.transaction(async (db) => {
      await verifyTriggers(db);
      const previous = await readBackup(db, appVersion);
      // Refuse to replace data if the safety snapshot cannot be imported by this version.
      parseBackup(serializeBackup(previous));
      await saveSafety(previous);
      await replaceContents(db, document);
    });
  }
}
