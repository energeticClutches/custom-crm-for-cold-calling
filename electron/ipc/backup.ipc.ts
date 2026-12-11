import { randomUUID } from 'node:crypto';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { BackupPreview, RestoreResult } from '../../shared/types/settings';
import type { FileDialogs } from './dialogs';
import { AppError } from './errors';
import type { createIpcRegistry } from './registry';

export interface BackupIpcDeps {
  create: (folder: string) => { filePath: string };
  /** Checks the file and keeps a verified copy ready. */
  prepare: (filePath: string) => Omit<BackupPreview, 'token'>;
  /** Replaces the database with the prepared copy. */
  restore: () => RestoreResult;
}

export function registerBackupIpc(
  registry: ReturnType<typeof createIpcRegistry>,
  dialogs: FileDialogs,
  deps: BackupIpcDeps,
): void {
  // Only the file checked last can be restored, and only once.
  let ready: string | null = null;

  registry.register(IPC_CHANNELS.backupCreate, async () => {
    const folder = await dialogs.chooseBackupFolder();
    return folder ? deps.create(folder) : null;
  });
  registry.register(IPC_CHANNELS.backupChoose, async () => {
    const filePath = await dialogs.chooseBackupFile();
    if (!filePath) return null;
    ready = null;
    const preview = deps.prepare(filePath);
    ready = randomUUID();
    return { ...preview, token: ready };
  });
  registry.register(IPC_CHANNELS.backupRestore, ({ token }) => {
    if (token !== ready) throw new AppError('CONFLICT', 'The chosen backup is no longer ready. Choose the file again.');
    ready = null;
    return deps.restore();
  });
}
