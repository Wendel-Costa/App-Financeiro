import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  BACKUP_MIME_TYPE,
  backupFileName,
  serializeBackup,
  type BackupDocument,
} from '../domain/backup';

type CreateBackup = () => Promise<BackupDocument>;
export type BackupDelivery =
  { status: 'saved' | 'shared'; fileName: string } | { status: 'cancelled' | 'unavailable' };

export class IncompleteBackupError extends Error {
  constructor() {
    super('Não foi possível remover um arquivo incompleto.');
  }
}

function pickerCancelled(error: unknown): boolean {
  return (
    !!error && typeof error === 'object' && 'code' in error && error.code === 'ERR_PICKER_CANCELLED'
  );
}

/** Only called for a newly created file, never an existing user's backup. */
async function writeVerified(file: File, content: string) {
  try {
    await file.write(content, { encoding: 'utf8' });
    if ((await file.text()) !== content) throw new Error('Conteúdo do backup divergente.');
  } catch (error) {
    try {
      file.delete();
    } catch {
      throw new IncompleteBackupError();
    }
    throw error;
  }
}

const CACHE_RETENTION_MS = 24 * 60 * 60 * 1000;
const BACKUP_NAME_PATTERN = /^financeiro_backup_\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.txt$/;

function cleanExpiredShareFiles(directory: Directory, now: number) {
  try {
    for (const entry of directory.list()) {
      if (!(entry instanceof File) || !BACKUP_NAME_PATTERN.test(entry.name)) continue;
      try {
        const modified = entry.modificationTime;
        if (modified !== null && now - modified >= CACHE_RETENTION_MS) entry.delete();
      } catch {
        // A stale temporary file must not prevent a new backup.
      }
    }
  } catch {
    // Android can clear the cache between accesses.
  }
}

/** Android document picker grants access only to the user's chosen folder. */
export async function pickBackupFolder(): Promise<Directory | null> {
  try {
    return await Directory.pickDirectoryAsync();
  } catch (error) {
    if (pickerCancelled(error)) return null;
    throw error;
  }
}

/** A reusable verified write to an already chosen folder. SAF creates a new
 * document; Android may disambiguate its display name. */
export async function writeBackupToFolder(
  directory: Directory,
  document: BackupDocument,
): Promise<string> {
  const fileName = backupFileName(document);
  const content = serializeBackup(document);
  const file = directory.createFile(fileName, BACKUP_MIME_TYPE);
  await writeVerified(file, content);
  return fileName;
}

export async function saveBackupToFolder(create: CreateBackup): Promise<BackupDelivery> {
  const directory = await pickBackupFolder();
  if (!directory) return { status: 'cancelled' };
  const document = await create();
  return { status: 'saved', fileName: await writeBackupToFolder(directory, document) };
}

/** No network transfer by the app. Only the Android system chooser receives
 * the file URI. Retain the temporary copy while the target app may read it. */
export async function shareBackupFile(create: CreateBackup): Promise<BackupDelivery> {
  if (!(await Sharing.isAvailableAsync())) return { status: 'unavailable' };
  const document = await create();
  const fileName = backupFileName(document);
  const content = serializeBackup(document);
  const directory = new Directory(Paths.cache, 'financeiro-backup-share');
  directory.create({ idempotent: true, intermediates: true });
  cleanExpiredShareFiles(directory, Date.now());
  const file = new File(directory, fileName);
  file.create({ overwrite: false });
  await writeVerified(file, content);
  await Sharing.shareAsync(file.uri, {
    mimeType: BACKUP_MIME_TYPE,
    dialogTitle: 'Compartilhar backup financeiro',
  });
  // expo-sharing cannot distinguish delivery from cancellation.
  return { status: 'shared', fileName };
}
