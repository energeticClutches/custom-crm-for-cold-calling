import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { Db } from '../../database/db';
import { listImportBatches } from '../services/import/batches';
import {
  deleteAllLeads,
  deleteLeads,
  deleteUploadLeads,
  previewDeleteAllLeads,
  previewDeleteLeads,
  previewDeleteUpload,
  previewReset,
  resetApp,
  type DeletionOptions,
} from '../services/deletion.service';
import type { createIpcRegistry } from './registry';

/**
 * Deleting leads, deleting an upload's leads, deleting all leads and resetting the app.
 * Each has a preview (counts only) and an action that backs up first. There is no channel
 * for one call, activity, follow-up or reminder, and none for changing a saved call.
 */
export function registerDeletionIpc(
  registry: ReturnType<typeof createIpcRegistry>,
  db: Db,
  options: DeletionOptions,
): void {
  registry.register(IPC_CHANNELS.leadsDeletePreview, ({ ids }) => previewDeleteLeads(db, ids));
  registry.register(IPC_CHANNELS.leadsDelete, ({ ids }) => deleteLeads(db, ids, options));

  registry.register(IPC_CHANNELS.importBatchesList, () => listImportBatches(db));
  registry.register(IPC_CHANNELS.importBatchDeletePreview, ({ batchId }) => previewDeleteUpload(db, batchId));
  registry.register(IPC_CHANNELS.importBatchDelete, ({ batchId }) => deleteUploadLeads(db, batchId, options));

  registry.register(IPC_CHANNELS.dataDeleteAllPreview, () => previewDeleteAllLeads(db));
  registry.register(IPC_CHANNELS.dataDeleteAll, () => deleteAllLeads(db, options));
  registry.register(IPC_CHANNELS.dataResetPreview, () => previewReset(db));
  registry.register(IPC_CHANNELS.dataReset, () => resetApp(db, options));
}
