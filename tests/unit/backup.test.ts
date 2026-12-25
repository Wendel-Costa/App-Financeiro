import {
  backupFileName,
  backupRow,
  createBackupDocument,
  serializeBackup,
  type BackupTables,
} from '../../src/features/backups/domain/backup';
import { BACKUP_TABLES } from '../../src/features/backups/domain/backup-schema';

function emptyTables() {
  return Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupTables;
}

describe('Formato lógico do backup', () => {
  it('serializa as 18 tabelas e preserva Unicode, centavos, identificadores, nulos e zeros', () => {
    const tables = {
      ...emptyTables(),
      settings: [{ key: 'text', value: 'Ação\n📚', updated_at: '2027-02-01T00:00:00Z' }],
      opening_balance: [
        {
          id: 1,
          start_date: '2027-02-01',
          amount_cents: -Number.MAX_SAFE_INTEGER,
          updated_at: 'x',
        },
      ],
      financial_cycle_rules: [{ id: 1, start_day: 20, effective_from: null }],
      accounts: [{ id: 'id', name: 'Banco', name_key: 'banco', archived: 0 }],
    };
    const document = createBackupDocument(
      tables,
      null,
      '0.1.0',
      new Date('2027-02-10T14:30:00.123Z'),
    );
    expect(backupFileName(document)).toBe('financeiro_backup_2027-02-10T14-30-00-123Z.txt');
    const text = serializeBackup(document);
    expect(text).toContain('Ação\\n📚');
    expect(text.endsWith('\n')).toBe(true);
    expect(JSON.parse(text)).toEqual(document);
    expect(Object.keys(document.tables)).toHaveLength(18);
  });

  it.each([
    null,
    [],
    {},
    { id: 1, start_day: 20, effective_from: null, extra: 2 },
    { id: 1, start_day: 20 },
    { id: 1, start_day: '20', effective_from: null },
    { id: Number.MAX_SAFE_INTEGER + 1, start_day: 20, effective_from: null },
    { id: 1, start_day: Infinity, effective_from: null },
  ])('recusa registro incompatível sem coerção: %j', (value) => {
    expect(() => backupRow('financial_cycle_rules', value)).toThrow();
  });

  it('recusa tabelas incompletas, sequência inválida e nome de arquivo inseguro', () => {
    const now = new Date('2027-02-10T14:30:00.123Z');
    expect(() => createBackupDocument({} as BackupTables, null, '0.1.0', now)).toThrow();
    expect(() => createBackupDocument(emptyTables(), -1, '0.1.0', now)).toThrow();
    expect(() => createBackupDocument(emptyTables(), null, '', now)).toThrow();
    expect(() => backupFileName({ exportedAt: '../segredo' })).toThrow();
    expect(() => backupFileName({ exportedAt: '2027-02-30T00:00:00.000Z' })).toThrow();
  });
});
