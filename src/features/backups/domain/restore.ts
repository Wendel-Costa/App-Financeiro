import { isFinancialDate } from '../../../core/dates/dates';
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  backupFileName,
  createBackupDocument,
  type BackupDocument,
  type BackupTables,
} from './backup';
import { BACKUP_SCHEMA_VERSION, BACKUP_TABLES } from './backup-schema';

export const MAX_RESTORE_BYTES = 32 * 1024 * 1024;
export const MAX_RESTORE_ROWS = 150_000;

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

function reject(message: string): never {
  throw new BackupValidationError(message);
}

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return reject('Estrutura de backup inválida.');
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).length !== keys.length ||
    keys.some((key) => !Object.prototype.hasOwnProperty.call(record, key))
  )
    return reject('Campos ausentes ou desconhecidos no backup.');
  return record;
}

/** Reject ambiguous JSON keys and rounded/non-integer number literals before
 * the parsed values are trusted. The caller has already verified JSON syntax. */
function checkTokens(text: string) {
  const stack: (Set<string> | null)[] = [];
  const tokens =
    /"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    if (token === '{') stack.push(new Set());
    else if (token === '[') stack.push(null);
    else if (token === '}' || token === ']') stack.pop();
    else if (token.startsWith('"')) {
      let end = (match.index ?? 0) + token.length;
      while (/\s/.test(text.charAt(end)) && end < text.length) end++;
      if (text.charAt(end) === ':') {
        const set = stack[stack.length - 1];
        const key = JSON.parse(token) as string;
        if (!set || set.has(key)) reject('O backup contém campos duplicados.');
        set.add(key);
      }
    } else if (/^-?\d/.test(token)) {
      if (!/^-?(?:0|[1-9]\d*)$/.test(token) || !Number.isSafeInteger(Number(token)))
        reject('O backup contém números que não são inteiros seguros.');
    }
  }
}

function validUnicode(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const value = text.charCodeAt(i);
    if (value >= 0xd800 && value <= 0xdbff) {
      const next = text.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (value >= 0xdc00 && value <= 0xdfff) return false;
  }
  return true;
}

/** Decode once from the exact bytes selected, without relying on a permissive
 * native UTF-8 decoder (which could replace invalid bytes silently). */
export function decodeBackupBytes(bytes: Uint8Array): string {
  if (!bytes.length || bytes.length > MAX_RESTORE_BYTES)
    return reject('O arquivo está vazio ou excede 32 MiB.');
  const chunks: string[] = [];
  let units: number[] = [];
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++]!;
    let point = first;
    let remaining = 0;
    let minimum = 0;
    if (first >= 0xc2 && first <= 0xdf) {
      point = first & 31;
      remaining = 1;
      minimum = 0x80;
    } else if (first >= 0xe0 && first <= 0xef) {
      point = first & 15;
      remaining = 2;
      minimum = 0x800;
    } else if (first >= 0xf0 && first <= 0xf4) {
      point = first & 7;
      remaining = 3;
      minimum = 0x10000;
    } else if (first > 0x7f) reject('O arquivo não contém texto UTF-8 válido.');
    while (remaining--) {
      const next = bytes[i++];
      if (next === undefined || (next & 0xc0) !== 0x80)
        reject('O arquivo não contém texto UTF-8 válido.');
      point = (point << 6) | (next & 63);
    }
    if (point < minimum || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff))
      reject('O arquivo não contém texto UTF-8 válido.');
    if (point <= 0xffff) units.push(point);
    else {
      const pair = point - 0x10000;
      units.push(0xd800 + (pair >> 10), 0xdc00 + (pair & 1023));
    }
    if (units.length >= 4096) {
      chunks.push(String.fromCharCode(...units));
      units = [];
    }
  }
  if (units.length) chunks.push(String.fromCharCode(...units));
  return chunks.join('').replace(/^\uFEFF/, '');
}

const DATES = new Set([
  'date',
  'start_date',
  'effective_from',
  'end_date',
  'end_exclusive',
  'closing_date',
  'due_date',
  'paid_on',
  'effective_on',
  'cycle_start',
]);
const MONTHS = new Set(['month', 'salary_month']);
const TIMESTAMPS = new Set(['created_at', 'updated_at', 'recorded_at']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateScalarSemantics(document: BackupDocument) {
  for (const table of BACKUP_TABLES) {
    for (const row of document.tables[table]) {
      for (const [key, value] of Object.entries(row)) {
        if (value === null) continue;
        if (typeof value === 'string') {
          if (!validUnicode(value) || value.includes('\u0000'))
            reject('O backup contém texto inválido.');
          if (DATES.has(key) && !isFinancialDate(value))
            reject('O backup contém uma data financeira inválida.');
          if (MONTHS.has(key) && !isFinancialDate(value + '-01'))
            reject('O backup contém uma competência inválida.');
          if (
            TIMESTAMPS.has(key) &&
            (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
              !Number.isFinite(Date.parse(value)) ||
              new Date(value).toISOString() !== value)
          )
            reject('O backup contém um timestamp técnico inválido.');
          if ((key === 'id' || key.endsWith('_id')) && !UUID.test(value))
            reject('O backup contém um identificador inválido.');
        } else if ((key === 'id' || key.endsWith('_id') || key === 'version') && value <= 0)
          reject('O backup contém um identificador ou versão inválidos.');
      }
    }
  }
}

/** Count bytes without encoding or allocating a second large byte buffer. */
export function assertRestoreTextSize(text: string) {
  if (!text.trim() || text.length > MAX_RESTORE_BYTES)
    reject('O arquivo está vazio ou excede o limite de restauração.');
  let bytes = 0;
  for (const char of text) {
    const point = char.codePointAt(0)!;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
    if (bytes > MAX_RESTORE_BYTES) reject('O arquivo excede 32 MiB.');
  }
}

export function parseBackup(text: string): BackupDocument {
  const source = text.replace(/^\uFEFF/, '');
  assertRestoreTextSize(source);
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return reject('O arquivo não contém JSON válido.');
  }
  checkTokens(source);
  const envelope = object(raw, [
    'format',
    'formatVersion',
    'schemaVersion',
    'appVersion',
    'exportedAt',
    'currency',
    'tables',
    'sequences',
  ]);
  if (envelope.format !== BACKUP_FORMAT || envelope.formatVersion !== BACKUP_FORMAT_VERSION)
    return reject('Formato ou versão de backup incompatível.');
  if (envelope.schemaVersion !== BACKUP_SCHEMA_VERSION || envelope.currency !== 'BRL')
    return reject('Esquema de dados ou moeda incompatível.');
  if (
    typeof envelope.appVersion !== 'string' ||
    !/^\d+\.\d+\.\d+(?:[-+][0-9a-z.-]+)?$/i.test(envelope.appVersion) ||
    typeof envelope.exportedAt !== 'string'
  )
    return reject('Metadados do backup inválidos.');
  try {
    backupFileName({ exportedAt: envelope.exportedAt });
  } catch {
    return reject('Data de exportação inválida.');
  }
  const tables = object(envelope.tables, BACKUP_TABLES);
  let rows = 0;
  for (const table of BACKUP_TABLES) {
    const list = tables[table];
    if (!Array.isArray(list)) return reject('Uma tabela não possui uma lista de registros.');
    rows += list.length;
    if (rows > MAX_RESTORE_ROWS) return reject('O backup excede o limite de 150 mil registros.');
  }
  const sequences = object(envelope.sequences, ['investment_allocations']);
  const seq = sequences.investment_allocations;
  if (seq !== null && (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0))
    return reject('Sequência de alocações inválida.');
  let document: BackupDocument;
  try {
    document = createBackupDocument(
      tables as BackupTables,
      seq,
      envelope.appVersion,
      new Date(envelope.exportedAt),
    );
  } catch {
    return reject('O backup contém colunas ou valores incompatíveis.');
  }
  validateScalarSemantics(document);
  return document;
}

export function summarizeBackup(document: BackupDocument) {
  const t = document.tables;
  return {
    exportedAt: document.exportedAt,
    appVersion: document.appVersion,
    total: BACKUP_TABLES.reduce((sum, table) => sum + t[table].length, 0),
    accounts: t.accounts.length,
    categories: t.categories.length,
    income: t.income.length,
    expenses: t.expenses.filter((row) => row.kind === 'expense').length,
    cards: t.credit_cards.length,
    invoices: t.credit_invoices.length,
    payments: t.invoice_payments.length,
    fixed: t.fixed_expenses.length,
    occurrences: t.fixed_expense_occurrences.length,
    contributions: t.expenses.filter((row) => row.kind === 'investment').length,
    redemptions: t.investment_redemptions.length,
    goals: t.investment_goals.length,
    allocations: t.investment_allocations.length,
    templates: t.expense_templates.length,
  };
}
