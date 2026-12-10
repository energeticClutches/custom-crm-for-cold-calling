import { format } from 'date-fns';
import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import { exportLeads, leadsToExport } from '../services/export.service';
import {
  createLead,
  getFilterOptions,
  getLeadDetail,
  listLeads,
  setLeadArchived,
  setLeadStatus,
  updateLead,
} from '../services/leads.service';
import type { FileDialogs } from './dialogs';
import { AppError } from './errors';
import type { createIpcRegistry } from './registry';

export function registerLeadsIpc(registry: ReturnType<typeof createIpcRegistry>, db: Db, dialogs: FileDialogs): void {
  registry.register(IPC_CHANNELS.leadsList, (query) => listLeads(db, query));
  registry.register(IPC_CHANNELS.leadsGet, ({ id }) => getLeadDetail(db, id));
  registry.register(IPC_CHANNELS.leadsCreate, ({ lead, allowDuplicate }) => createLead(db, lead, { allowDuplicate }));
  registry.register(IPC_CHANNELS.leadsUpdate, ({ id, lead, allowDuplicate }) =>
    updateLead(db, id, lead, { allowDuplicate }),
  );
  registry.register(IPC_CHANNELS.leadsSetStatus, ({ ids, status }) => setLeadStatus(db, ids, status));
  registry.register(IPC_CHANNELS.leadsSetArchived, ({ id, archived }) => {
    setLeadArchived(db, id, archived);
    return null;
  });
  registry.register(IPC_CHANNELS.leadsFilterOptions, () => getFilterOptions(db));

  registry.register(IPC_CHANNELS.leadsExport, async (input) => {
    if (leadsToExport(db, input).length === 0) throw new AppError('NOT_FOUND', 'There are no leads to export.');
    const filePath = await dialogs.chooseSaveFile({
      title: 'Export leads',
      defaultName: `leads-${format(new Date(), 'yyyy-MM-dd')}.${input.format}`,
      format: input.format,
    });
    if (!filePath) return null;
    return { filePath, count: await exportLeads(db, input, filePath) };
  });
}
