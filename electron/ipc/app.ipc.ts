import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { AppInfo } from '../../shared/types/api';
import { AppError } from './errors';
import type { createIpcRegistry } from './registry';

export interface AppIpcDeps {
  getInfo: () => AppInfo;
  openFolder: (folder: string) => Promise<string>;
  logPageError: (message: string, detail: string) => void;
}

export function registerAppIpc(registry: ReturnType<typeof createIpcRegistry>, deps: AppIpcDeps): void {
  registry.register(IPC_CHANNELS.appGetInfo, () => deps.getInfo());

  // A page stuck in a loop must not fill the disk.
  let logged = 0;
  registry.register(IPC_CHANNELS.appLogError, ({ message, detail }) => {
    if (logged++ < 50) deps.logPageError(message, detail);
    return null;
  });

  registry.register(IPC_CHANNELS.appOpenDataFolder, async () => {
    // Only ever opens the app's own data folder; the renderer cannot pass a path.
    const problem = await deps.openFolder(deps.getInfo().dataFolder);
    if (problem) {
      throw new AppError('INTERNAL', 'The data folder could not be opened.');
    }
    return null;
  });
}
