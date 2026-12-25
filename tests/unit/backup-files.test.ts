import { Directory, File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  createBackupDocument,
  serializeBackup,
  type BackupTables,
} from '../../src/features/backups/domain/backup';
import { BACKUP_TABLES } from '../../src/features/backups/domain/backup-schema';
import {
  IncompleteBackupError,
  saveBackupToFolder,
  shareBackupFile,
} from '../../src/features/backups/infrastructure/backup-files';

jest.mock('expo-file-system', () => {
  class MockFile {
    uri = 'file:///cache/financeiro_backup_2027-02-10T14-30-00-123Z.txt';
    name = 'financeiro_backup_2027-02-10T14-30-00-123Z.txt';
    modificationTime = Date.now();
    create = jest.fn();
    delete = jest.fn();
    private content = '';
    write = jest.fn(async (value: string) => {
      this.content = value;
    });
    text = jest.fn(async () => this.content);
  }
  class MockDirectory {
    static pickDirectoryAsync = jest.fn();
    create = jest.fn();
    list = jest.fn(() => []);
    createFile = jest.fn(() => new MockFile());
  }
  return { File: MockFile, Directory: MockDirectory, Paths: { cache: 'file:///cache/' } };
});
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

const tables = Object.fromEntries(
  BACKUP_TABLES.map((table) => [table, []]),
) as unknown as BackupTables;
const document = createBackupDocument(tables, null, '0.1.0', new Date('2027-02-10T14:30:00.123Z'));
const fileName = 'financeiro_backup_2027-02-10T14-30-00-123Z.txt';

function pickedFile() {
  const folder = new Directory('file:///documents/');
  const file = new File(folder, fileName);
  jest.mocked(Directory.pickDirectoryAsync).mockResolvedValue(folder);
  jest.mocked(folder.createFile).mockReturnValue(file);
  jest.mocked(file.text).mockResolvedValue(serializeBackup(document));
  return { folder, file };
}

describe('Entrega do arquivo de backup', () => {
  it('escreve UTF-8 em novo documento selecionado e verifica conteúdo', async () => {
    const { folder, file } = pickedFile();
    const create = jest.fn(async () => document);
    await expect(saveBackupToFolder(create)).resolves.toEqual({ status: 'saved', fileName });
    expect(folder.createFile).toHaveBeenCalledWith(fileName, 'text/plain');
    expect(file.write).toHaveBeenCalledWith(serializeBackup(document), { encoding: 'utf8' });
    expect(file.text).toHaveBeenCalled();
    expect(file.delete).not.toHaveBeenCalled();
  });

  it('cancelamento da pasta não cria arquivo nem consulta o banco', async () => {
    jest
      .mocked(Directory.pickDirectoryAsync)
      .mockRejectedValueOnce({ code: 'ERR_PICKER_CANCELLED' });
    const create = jest.fn(async () => document);
    await expect(saveBackupToFolder(create)).resolves.toEqual({ status: 'cancelled' });
    expect(create).not.toHaveBeenCalled();
  });

  it('remove apenas o arquivo recém-criado quando escrita ou verificação falha', async () => {
    const { file } = pickedFile();
    jest.mocked(file.text).mockResolvedValue('truncado');
    await expect(saveBackupToFolder(async () => document)).rejects.toThrow('divergente');
    expect(file.delete).toHaveBeenCalledTimes(1);
    jest.mocked(file.write).mockRejectedValueOnce(new Error('erro disco'));
    jest.mocked(file.delete).mockImplementationOnce(() => {
      throw new Error('sem permissão');
    });
    await expect(saveBackupToFolder(async () => document)).rejects.toBeInstanceOf(
      IncompleteBackupError,
    );
  });

  it('compartilha somente o URI do TXT verificado com MIME correto', async () => {
    await expect(shareBackupFile(async () => document)).resolves.toEqual({
      status: 'shared',
      fileName,
    });
    expect(Sharing.shareAsync).toHaveBeenCalledWith(expect.stringContaining(fileName), {
      mimeType: 'text/plain',
      dialogTitle: 'Compartilhar backup financeiro',
    });
  });

  it('não consulta nem cria arquivo quando compartilhamento está indisponível', async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
    const create = jest.fn(async () => document);
    await expect(shareBackupFile(create)).resolves.toEqual({ status: 'unavailable' });
    expect(create).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });
});
