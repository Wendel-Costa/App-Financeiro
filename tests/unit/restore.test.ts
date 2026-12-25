import {
  createBackupDocument,
  serializeBackup,
  type BackupTables,
} from '../../src/features/backups/domain/backup';
import { BACKUP_TABLES } from '../../src/features/backups/domain/backup-schema';
import {
  parseBackup,
  decodeBackupBytes,
  BackupValidationError,
} from '../../src/features/backups/domain/restore';

const tables = () =>
  Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupTables;
const now = new Date('2027-02-10T15:00:00Z');
const document = () => createBackupDocument(tables(), null, '0.1.0', now);
const valid = () => serializeBackup(document());

describe('Validação de backup C36', () => {
  it('aceita o formato exportado, com ou sem BOM', () => {
    expect(parseBackup(valid())).toEqual(document());
    expect(parseBackup('\uFEFF' + valid())).toEqual(document());
  });
  it.each([
    '',
    '{',
    '[]',
    'null',
    valid().replace('"formatVersion": 1', '"formatVersion": 2'),
    valid().replace('"schemaVersion": 18', '"schemaVersion": 17'),
    valid().replace('"currency": "BRL"', '"currency": "USD"'),
    valid().replace('"formatVersion": 1', '"formatVersion": 1,"formatVersion":1'),
    valid().replace('"formatVersion": 1', '"formatVersion": 1.00000000000000001'),
    valid().replace('"investment_allocations": null', '"investment_allocations": 9007199254740992'),
    valid().replace('"settings": [],', ''),
    valid().replace('"settings": [],', '"extra": [], "settings": [],'),
    valid().replace('2027-02-10T15:00:00.000Z', '2027-02-30T15:00:00.000Z'),
  ])('recusa formato incompatível ou ambíguo', (text) => {
    expect(() => parseBackup(text)).toThrow(BackupValidationError);
  });
  it('valida datas civis e timestamps dos registros', () => {
    const invalid = createBackupDocument(
      {
        ...tables(),
        opening_balance: [
          { id: 1, start_date: '2027-02-30', amount_cents: 100, updated_at: now.toISOString() },
        ],
      },
      null,
      '0.1.0',
      now,
    );
    expect(() => parseBackup(serializeBackup(invalid))).toThrow(/data financeira/);
    const invalidDate = createBackupDocument(
      { ...tables(), settings: [{ key: 'a', value: 'b', updated_at: '2027-02-10' }] },
      null,
      '0.1.0',
      now,
    );
    expect(() => parseBackup(serializeBackup(invalidDate))).toThrow(/timestamp/);
  });
  it('decodifica UTF-8 sem perdas, incluindo BOM, acentos e emoji', () => {
    expect(
      decodeBackupBytes(
        Uint8Array.from([0xef, 0xbb, 0xbf, 0x61, 0xc3, 0xa7, 0xf0, 0x9f, 0x93, 0x9a]),
      ),
    ).toBe('aç📚');
  });
  it.each([[0xc0, 0xaf], [0xe2, 0x82], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0x80]])(
    'recusa UTF-8 inválido',
    (...bytes) => {
      expect(() => decodeBackupBytes(Uint8Array.from(bytes))).toThrow(BackupValidationError);
    },
  );
});
