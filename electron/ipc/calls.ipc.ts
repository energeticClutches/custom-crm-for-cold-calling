import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import { recordActivity } from '../services/activities.service';
import { getCallFilterOptions, listCalls, logCall } from '../services/calls.service';
import type { createIpcRegistry } from './registry';

/** Calls and manually recorded activities. There is deliberately no way to edit or delete either. */
export function registerCallsIpc(registry: ReturnType<typeof createIpcRegistry>, db: Db): void {
  registry.register(IPC_CHANNELS.callsList, (query) => listCalls(db, query));
  registry.register(IPC_CHANNELS.callsCreate, (input) => logCall(db, input));
  registry.register(IPC_CHANNELS.callsFilterOptions, () => getCallFilterOptions(db));
  registry.register(IPC_CHANNELS.activitiesCreate, (input) => recordActivity(db, input));
}
