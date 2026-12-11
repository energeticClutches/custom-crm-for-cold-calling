import type { Db } from '../../database/db';
import { getAllSettings, setSetting } from '../../database/repositories/settings.repository';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import { addListValue, getLists, removeListValue, renameListValue } from '../services/settings.service';
import type { createIpcRegistry } from './registry';

export function registerSettingsIpc(registry: ReturnType<typeof createIpcRegistry>, db: Db): void {
  registry.register(IPC_CHANNELS.settingsGetAll, () => getAllSettings(db));
  registry.register(IPC_CHANNELS.settingsUpdate, ({ key, value }) => {
    setSetting(db, key, value);
    return getAllSettings(db);
  });
  registry.register(IPC_CHANNELS.settingsGetLists, () => getLists(db));
  registry.register(IPC_CHANNELS.settingsListAdd, (input) => addListValue(db, input));
  registry.register(IPC_CHANNELS.settingsListRename, (input) => renameListValue(db, input));
  registry.register(IPC_CHANNELS.settingsListRemove, (input) => removeListValue(db, input));
}
