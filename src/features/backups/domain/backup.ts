import type { SqlValue } from '../../../core/database/database';
import {
  BACKUP_SCHEMA,
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLES,
  type BackupTable,
} from './backup-schema';

export const BACKUP_FORMAT = 'financeiro-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_MIME_TYPE = 'text/plain';

export type BackupRow = Readonly<Record<string, SqlValue>>;
export type BackupTables = Readonly<Record<BackupTable, readonly BackupRow[]>>;
export type BackupDocument = Readonly<{
  format: typeof BACKUP_FORMAT;
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  appVersion: string;
  exportedAt: string;
  currency: 'BRL';
  tables: BackupTables;
  sequences: Readonly<{ investment_allocations: number | null }>;
}>;

/** Check lossless SQL scalar representation and reject omissions/unknown columns.
 * Domain/link validation of imported documents belongs to the C36 restore path. */
export function backupRow(table: BackupTable, row: unknown): BackupRow {
  if (!row || typeof row !== 'object' || Array.isArray(row))
    throw new Error('Registro incompatível com o formato de backup.');
  const data = row as Record<string, unknown>;
  const columns = Object.entries(BACKUP_SCHEMA[table]);
  if (Object.keys(data).length !== columns.length)
    throw new Error('Colunas incompatíveis com o formato de backup.');
  const output: Record<string, SqlValue> = {};
  for (const [key, type] of columns) {
    if (!Object.prototype.hasOwnProperty.call(data, key))
      throw new Error('Coluna ausente no backup.');
    const value = data[key];
    if (value === null && type.endsWith('?')) output[key] = null;
    else if (type.startsWith('text') && typeof value === 'string') output[key] = value;
    else if (type.startsWith('integer') && typeof value === 'number' && Number.isSafeInteger(value))
      output[key] = value;
    else throw new Error('Valor incompatível com uma exportação sem perda de dados.');
  }
  return output;
}

export function createBackupDocument(
  tables: BackupTables,
  sequence: number | null,
  appVersion: string,
  now: Date,
): BackupDocument {
  if (!appVersion.trim()) throw new Error('Versão do aplicativo inválida.');
  if (Object.keys(tables).length !== BACKUP_TABLES.length)
    throw new Error('Conjunto de tabelas incompatível.');
  const checked = {} as Record<BackupTable, BackupRow[]>;
  for (const table of BACKUP_TABLES) {
    if (!Array.isArray(tables[table])) throw new Error('Tabela ausente no backup.');
    checked[table] = tables[table].map((row) => backupRow(table, row));
  }
  if (sequence !== null && (!Number.isSafeInteger(sequence) || sequence < 0))
    throw new Error('Sequência SQLite incompatível.');
  const maximum = checked.investment_allocations.reduce(
    (max, row) => Math.max(max, row.id as number),
    0,
  );
  if ((sequence ?? 0) < maximum) throw new Error('Sequência de alocações incompatível.');
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion,
    exportedAt: now.toISOString(),
    currency: 'BRL',
    tables: checked,
    sequences: { investment_allocations: sequence },
  };
}

export function backupFileName(document: Pick<BackupDocument, 'exportedAt'>): string {
  const date = document.exportedAt;
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString() !== date
  )
    throw new Error('Data de exportação inválida.');
  return `financeiro_backup_${date.replace(/[:.]/g, '-')}.txt`;
}

export function serializeBackup(document: BackupDocument): string {
  return JSON.stringify(document, null, 2) + '\n';
}
