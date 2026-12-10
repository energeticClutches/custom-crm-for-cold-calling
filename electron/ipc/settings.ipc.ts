import type { Db } from '../../database/db';
import { getAllSettings } from '../../database/repositories/settings.repository';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { createIpcRegistry } from './registry';

export function registerSettingsIpc(registry: ReturnType<typeof createIpcRegistry>, db: Db): void {
  registry.register(IPC_CHANNELS.settingsGetAll, () => getAllSettings(db));
}
