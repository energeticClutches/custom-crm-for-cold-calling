/**
 * The complete allow-list of IPC channels. The preload script exposes only these,
 * and the main process registers a validated handler for each one.
 */
export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  appOpenDataFolder: 'app:open-data-folder',
  settingsGetAll: 'settings:get-all',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export const ALL_IPC_CHANNELS: readonly IpcChannel[] = Object.values(IPC_CHANNELS);
