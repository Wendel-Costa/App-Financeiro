import { File, FileMode } from 'expo-file-system';
import { openDatabaseAsync } from 'expo-sqlite';
import { pickAndPrepareRestore } from '../../src/features/backups/infrastructure/restore-files';
import { prepareRestore } from '../../src/features/backups/infrastructure/restore-repository';
import { MAX_RESTORE_BYTES } from '../../src/features/backups/domain/restore';

jest.mock('expo-file-system', () => ({
  File: { pickFileAsync: jest.fn() },
  FileMode: { ReadOnly: 'r' },
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('../../src/features/backups/infrastructure/restore-repository', () => ({
  prepareRestore: jest.fn(),
}));

function picker(file: unknown) {
  jest
    .mocked(File.pickFileAsync)
    .mockResolvedValueOnce({ canceled: false, result: file } as unknown as Awaited<
      ReturnType<typeof File.pickFileAsync>
    >);
}
describe('Leitura de arquivo para restauração', () => {
  it('cancela sem leitura ou reconstrução', async () => {
    jest
      .mocked(File.pickFileAsync)
      .mockResolvedValueOnce({ canceled: true, result: null } as unknown as Awaited<
        ReturnType<typeof File.pickFileAsync>
      >);
    expect(await pickAndPrepareRestore()).toBeNull();
    expect(prepareRestore).not.toHaveBeenCalled();
  });
  it('lê os mesmos bytes em partes, fecha e usa SQLite isolado', async () => {
    const handle = {
      readBytes: jest
        .fn()
        .mockResolvedValueOnce(Uint8Array.from([123, 125]))
        .mockResolvedValueOnce(new Uint8Array()),
      close: jest.fn(),
    };
    const open = jest.fn(() => handle);
    picker({ size: 2, open });
    await pickAndPrepareRestore();
    expect(open).toHaveBeenCalledWith(FileMode.ReadOnly);
    expect(handle.close).toHaveBeenCalledTimes(1);
    expect(prepareRestore).toHaveBeenCalledWith('{}', expect.any(Function));
    const factory = jest.mocked(prepareRestore).mock.calls[0]?.[1];
    await factory?.();
    expect(openDatabaseAsync).toHaveBeenCalledWith(':memory:', { useNewConnection: true });
  });
  it('fecha o documento mesmo quando a leitura falha e não valida conteúdo incompleto', async () => {
    const handle = {
      readBytes: jest.fn().mockRejectedValueOnce(new Error('falha')),
      close: jest.fn(),
    };
    picker({ size: 2, open: () => handle });
    await expect(pickAndPrepareRestore()).rejects.toThrow('falha');
    expect(handle.close).toHaveBeenCalledTimes(1);
    expect(prepareRestore).not.toHaveBeenCalled();
  });
  it('rejeita arquivo acima do limite sem abrir', async () => {
    const open = jest.fn();
    picker({ size: MAX_RESTORE_BYTES + 1, open });
    await expect(pickAndPrepareRestore()).rejects.toThrow(/32 MiB/);
    expect(open).not.toHaveBeenCalled();
    expect(prepareRestore).not.toHaveBeenCalled();
  });
});
