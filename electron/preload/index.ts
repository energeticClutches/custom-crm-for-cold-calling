import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import type { AppApi } from '../../shared/types/api';

/**
 * The renderer's only bridge to the main process. Each function calls one fixed,
 * allow-listed channel; the renderer cannot choose a channel name, and ipcRenderer
 * itself is never exposed.
 */
const api: AppApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
    openDataFolder: () => ipcRenderer.invoke(IPC_CHANNELS.appOpenDataFolder),
  },
  settings: {
    getAll: () => ipcRenderer.invoke(IPC_CHANNELS.settingsGetAll),
  },
};

contextBridge.exposeInMainWorld('api', Object.freeze(api));
