import { File, FileMode } from 'expo-file-system';
import { openDatabaseAsync } from 'expo-sqlite';
import { BackupValidationError, decodeBackupBytes, MAX_RESTORE_BYTES } from '../domain/restore';
import { prepareRestore, type PreparedRestore } from './restore-repository';

/** A bounded read from the selected document. No persistent copy or URI is
 * retained, and the same parsed content is used for preview and restoration. */
export async function pickAndPrepareRestore(): Promise<PreparedRestore | null> {
  const result = await File.pickFileAsync({ mimeTypes: ['*/*'] });
  if (result.canceled) return null;
  const file = result.result;
  if (file.size > MAX_RESTORE_BYTES) throw new BackupValidationError('O arquivo excede 32 MiB.');
  const handle = file.open(FileMode.ReadOnly);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await handle.readBytes(Math.min(64 * 1024, MAX_RESTORE_BYTES + 1 - size));
      if (!chunk.length) break;
      size += chunk.length;
      if (size > MAX_RESTORE_BYTES) throw new BackupValidationError('O arquivo excede 32 MiB.');
      chunks.push(chunk);
    }
  } finally {
    handle.close();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return prepareRestore(decodeBackupBytes(bytes), () =>
    openDatabaseAsync(':memory:', { useNewConnection: true }),
  );
}
