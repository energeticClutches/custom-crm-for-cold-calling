import { ZodError, type z } from 'zod';
import { ALL_IPC_CHANNELS, type IpcChannel } from '../../shared/constants/ipc';
import { ipcInputSchemas } from '../../shared/schemas/ipc';
import type { ApiResult } from '../../shared/types/api';
import { AppError } from './errors';

/** Minimal shape of Electron's ipcMain and invoke event, so handlers are testable without Electron. */
export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => unknown): void;
}
export interface IpcEventLike {
  senderFrame?: { url: string; parent: unknown } | null;
}

type InputOf<C extends IpcChannel> = z.infer<(typeof ipcInputSchemas)[C]>;
export type IpcHandler<C extends IpcChannel, R> = (input: InputOf<C>) => R | Promise<R>;

export interface IpcRegistryOptions {
  ipcMain: IpcMainLike;
  /** Returns true only for the app's own top-level renderer page. */
  isTrustedSender: (url: string) => boolean;
  logError: (message: string, err: unknown) => void;
}

/**
 * Registers handlers for allow-listed channels only. Every call is checked for a trusted
 * sender, its payload validated with the channel's Zod schema, and its result wrapped in
 * an ApiResult. Unexpected errors are logged and replaced with a generic message.
 */
export function createIpcRegistry(options: IpcRegistryOptions) {
  const registered = new Set<IpcChannel>();

  function register<C extends IpcChannel, R>(channel: C, handler: IpcHandler<C, R>): void {
    if (!ALL_IPC_CHANNELS.includes(channel)) {
      throw new Error(`IPC channel "${channel}" is not on the allow-list.`);
    }
    if (registered.has(channel)) {
      throw new Error(`IPC channel "${channel}" is already registered.`);
    }
    registered.add(channel);

    options.ipcMain.handle(channel, async (event, ...args): Promise<ApiResult<R>> => {
      const frame = event.senderFrame;
      if (!frame || frame.parent || !options.isTrustedSender(frame.url)) {
        return { ok: false, error: { code: 'FORBIDDEN', message: 'Request rejected.' } };
      }
      if (args.length > 1) {
        return { ok: false, error: { code: 'VALIDATION', message: 'Invalid request.' } };
      }
      try {
        const input = ipcInputSchemas[channel].parse(args[0]) as InputOf<C>;
        const data = await handler(input);
        return { ok: true, data };
      } catch (err) {
        return toErrorResult(channel, err, options.logError);
      }
    });
  }

  return {
    register,
    /** Channels on the allow-list that have no handler yet (should be empty after startup). */
    missingChannels: (): IpcChannel[] => ALL_IPC_CHANNELS.filter((c) => !registered.has(c)),
  };
}

function toErrorResult(channel: string, err: unknown, logError: IpcRegistryOptions['logError']): ApiResult<never> {
  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_';
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, error: { code: 'VALIDATION', message: 'Some values are not valid.', fieldErrors } };
  }
  if (err instanceof AppError) {
    if (err.cause) logError(`IPC handler failed on "${channel}": ${err.message}`, err.cause);
    return { ok: false, error: { code: err.code, message: err.message } };
  }
  logError(`IPC handler failed on "${channel}"`, err);
  return {
    ok: false,
    error: { code: 'INTERNAL', message: databaseProblem(err) ?? 'Something went wrong. The details were written to the log file.' },
  };
}

/** A plain explanation for the database failures a user can do something about. */
function databaseProblem(err: unknown): string | null {
  const code = String((err as { code?: unknown } | null)?.code ?? '');
  const is = (...names: string[]) => names.some((name) => code.startsWith(`SQLITE_${name}`));
  if (is('FULL')) return 'The disk is full, so nothing was saved. Free some space and try again.';
  if (is('BUSY', 'LOCKED')) return 'The database is busy, so nothing was saved. Close any other program using it and try again.';
  if (is('CORRUPT', 'NOTADB')) return 'The database file appears to be damaged. Restore a backup from Settings.';
  if (is('READONLY', 'IOERR', 'CANTOPEN')) {
    return 'The database could not be read or written. Check the disk and its permissions, then restart the app.';
  }
  return null;
}
