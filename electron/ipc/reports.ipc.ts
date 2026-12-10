import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { ExportFormat } from '../../shared/constants/lead';
import { exportEodReport, getEodReport, saveEodSummary } from '../services/eod.service';
import { exportPeriodReport, getDashboard, getPeriodReport, listInteractions } from '../services/reports.service';
import type { FileDialogs } from './dialogs';
import type { createIpcRegistry } from './registry';

/** Dashboard and reports. Only the end-of-day summary is ever written to the database. */
export function registerReportsIpc(
  registry: ReturnType<typeof createIpcRegistry>,
  db: Db,
  dialogs: FileDialogs,
  options: { now?: () => Date } = {},
): void {
  const now = options.now ?? (() => new Date());

  /** Asks where to save, then writes. Null when the user cancels. */
  async function save(title: string, baseName: string, format: ExportFormat, write: (filePath: string) => Promise<void>) {
    const filePath = await dialogs.chooseSaveFile({ title, defaultName: `${baseName}.${format}`, format });
    if (!filePath) return null;
    await write(filePath);
    return { filePath };
  }

  registry.register(IPC_CHANNELS.dashboardGet, () => getDashboard(db, now()));
  registry.register(IPC_CHANNELS.reportsGet, (range) => getPeriodReport(db, range));
  registry.register(IPC_CHANNELS.reportsExport, ({ from, to, format }) =>
    save('Export report', from === to ? `report-${from}` : `report-${from}-to-${to}`, format, (filePath) =>
      exportPeriodReport(db, { from, to }, format, filePath),
    ),
  );
  registry.register(IPC_CHANNELS.reportsEodGet, ({ date }) => getEodReport(db, date, now()));
  registry.register(IPC_CHANNELS.reportsEodSave, (input) => saveEodSummary(db, input, now()));
  registry.register(IPC_CHANNELS.reportsEodExport, (input) => {
    // Fails before the save dialog opens if the day cannot be reported.
    getEodReport(db, input.date, now());
    return save('Export end-of-day report', `eod-${input.date}`, input.format, (filePath) =>
      exportEodReport(db, input, filePath, now()),
    );
  });
  registry.register(IPC_CHANNELS.activitiesList, (query) => listInteractions(db, query));
}
