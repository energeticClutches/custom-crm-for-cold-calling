import path from 'node:path';
import { app, type BrowserWindow, dialog } from 'electron';
import type { ExportFormat } from '../../shared/constants/lead';
import type { FileDialogs } from '../ipc/dialogs';

const FILTERS: Record<ExportFormat, { name: string; extensions: string[] }> = {
  csv: { name: 'CSV file', extensions: ['csv'] },
  xlsx: { name: 'Excel workbook', extensions: ['xlsx'] },
};

export function createFileDialogs(getWindow: () => BrowserWindow | null): FileDialogs {
  async function choosePath(options: Electron.OpenDialogOptions): Promise<string | null> {
    const window = getWindow();
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  }

  return {
    chooseImportFile: () =>
      choosePath({
        title: 'Choose a file to import',
        properties: ['openFile'],
        filters: [{ name: 'Excel or CSV', extensions: ['xlsx', 'csv'] }],
      }),
    chooseBackupFolder: () =>
      choosePath({
        title: 'Choose a folder for the backup',
        buttonLabel: 'Save backup here',
        properties: ['openDirectory', 'createDirectory'],
      }),
    chooseBackupFile: () =>
      choosePath({
        title: 'Choose a backup to restore',
        properties: ['openFile'],
        filters: [{ name: 'AI Lead Desk backup', extensions: ['db'] }],
      }),

    async chooseSaveFile({ title, defaultName, format }) {
      const options: Electron.SaveDialogOptions = {
        title,
        defaultPath: path.join(app.getPath('documents'), defaultName),
        filters: [FILTERS[format]],
        properties: ['showOverwriteConfirmation'],
      };
      const window = getWindow();
      const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
      return result.canceled || !result.filePath ? null : result.filePath;
    },
  };
}
