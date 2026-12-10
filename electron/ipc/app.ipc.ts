import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { AppInfo } from '../../shared/types/api';
import { AppError } from './errors';
import type { createIpcRegistry } from './registry';

export interface AppIpcDeps {
  getInfo: () => AppInfo;
  openFolder: (folder: string) => Promise<string>;
}

export function registerAppIpc(registry: ReturnType<typeof createIpcRegistry>, deps: AppIpcDeps): void {
  registry.register(IPC_CHANNELS.appGetInfo, () => deps.getInfo());

  registry.register(IPC_CHANNELS.appOpenDataFolder, async () => {
    // Only ever opens the app's own data folder; the renderer cannot pass a path.
    const problem = await deps.openFolder(deps.getInfo().dataFolder);
    if (problem) {
      throw new AppError('INTERNAL', 'The data folder could not be opened.');
    }
    return null;
  });
}
