import { z } from 'zod';
import { IPC_CHANNELS, type IpcChannel } from '../constants/ipc';

/** Calls that take no input must be sent with no payload at all. */
export const noPayload = z.undefined();

/** Input schema for every allow-listed IPC channel. */
export const ipcInputSchemas = {
  [IPC_CHANNELS.appGetInfo]: noPayload,
  [IPC_CHANNELS.appOpenDataFolder]: noPayload,
  [IPC_CHANNELS.settingsGetAll]: noPayload,
} satisfies Record<IpcChannel, z.ZodType>;
