import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import { createImportSessions } from '../services/import/session';
import type { FileDialogs } from './dialogs';
import type { createIpcRegistry } from './registry';

export function registerImportIpc(registry: ReturnType<typeof createIpcRegistry>, db: Db, dialogs: FileDialogs): void {
  const sessions = createImportSessions();

  registry.register(IPC_CHANNELS.importSelectFile, async () => {
    const filePath = await dialogs.chooseImportFile();
    return filePath ? sessions.open(filePath) : null;
  });
  registry.register(IPC_CHANNELS.importPreview, ({ token, sheet }) => sessions.preview(token, sheet));
  registry.register(IPC_CHANNELS.importAnalyse, ({ token, sheet, mapping }) => sessions.analyse(db, token, sheet, mapping));
  registry.register(IPC_CHANNELS.importRun, (input) => sessions.run(db, input));
  registry.register(IPC_CHANNELS.importSaveReport, async ({ token }) => {
    const filePath = await dialogs.chooseSaveFile({
      title: 'Save import report',
      defaultName: sessions.reportFileName(token),
      format: 'csv',
    });
    if (!filePath) return null;
    return { filePath, count: await sessions.writeReport(token, filePath) };
  });
}
