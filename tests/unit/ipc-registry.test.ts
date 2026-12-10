import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../electron/ipc/errors';
import { createIpcRegistry, type IpcEventLike, type IpcMainLike } from '../../electron/ipc/registry';
import { ALL_IPC_CHANNELS, IPC_CHANNELS } from '../../shared/constants/ipc';
import { ipcInputSchemas } from '../../shared/schemas/ipc';

type Listener = (event: IpcEventLike, ...args: unknown[]) => unknown;

function setup() {
  const handlers = new Map<string, Listener>();
  const ipcMain: IpcMainLike = { handle: (channel, listener) => void handlers.set(channel, listener) };
  const logError = vi.fn();
  const registry = createIpcRegistry({
    ipcMain,
    isTrustedSender: (url) => url === 'file:///app/index.html',
    logError,
  });
  const trusted: IpcEventLike = { senderFrame: { url: 'file:///app/index.html', parent: null } };
  const call = (channel: string, event: IpcEventLike, ...args: unknown[]) => {
    const listener = handlers.get(channel);
    if (!listener) throw new Error(`no handler for ${channel}`);
    return listener(event, ...args);
  };
  return { registry, handlers, logError, trusted, call };
}

describe('IPC registry', () => {
  it('has an input schema for every allow-listed channel', () => {
    for (const channel of ALL_IPC_CHANNELS) {
      expect(ipcInputSchemas[channel]).toBeDefined();
    }
  });

  it('refuses channels that are not on the allow-list and duplicate registration', () => {
    const { registry } = setup();
    expect(() => registry.register('fs:read-file' as never, () => null)).toThrow(/allow-list/);
    registry.register(IPC_CHANNELS.appGetInfo, () => null);
    expect(() => registry.register(IPC_CHANNELS.appGetInfo, () => null)).toThrow(/already registered/);
  });

  it('returns data wrapped in an ok result for a valid call', async () => {
    const { registry, trusted, call } = setup();
    registry.register(IPC_CHANNELS.appGetInfo, () => ({ hello: 'world' }));
    await expect(call(IPC_CHANNELS.appGetInfo, trusted)).resolves.toEqual({ ok: true, data: { hello: 'world' } });
  });

  it('rejects untrusted senders and sub-frames without running the handler', async () => {
    const { registry, call } = setup();
    const handler = vi.fn(() => 'secret');
    registry.register(IPC_CHANNELS.appGetInfo, handler);
    const remote = { senderFrame: { url: 'https://evil.example/', parent: null } };
    const subFrame = { senderFrame: { url: 'file:///app/index.html', parent: {} } };
    const noFrame = { senderFrame: null };
    for (const event of [remote, subFrame, noFrame]) {
      await expect(call(IPC_CHANNELS.appGetInfo, event)).resolves.toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects payloads that fail validation', async () => {
    const { registry, trusted, call } = setup();
    const handler = vi.fn(() => null);
    registry.register(IPC_CHANNELS.settingsGetAll, handler);
    await expect(call(IPC_CHANNELS.settingsGetAll, trusted, { sql: 'DROP TABLE leads' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    await expect(call(IPC_CHANNELS.settingsGetAll, trusted, undefined, 'extra')).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('passes AppError messages through and hides unexpected errors', async () => {
    const { registry, trusted, call, logError } = setup();
    registry.register(IPC_CHANNELS.appOpenDataFolder, () => {
      throw new AppError('NOT_FOUND', 'Folder is missing.');
    });
    registry.register(IPC_CHANNELS.appGetInfo, () => {
      throw new Error('SQLITE_CORRUPT: internal detail at C:\\secret\\path');
    });
    await expect(call(IPC_CHANNELS.appOpenDataFolder, trusted)).resolves.toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Folder is missing.' },
    });
    const result = (await call(IPC_CHANNELS.appGetInfo, trusted)) as { ok: false; error: { code: string; message: string } };
    expect(result.error.code).toBe('INTERNAL');
    expect(result.error.message).not.toContain('SQLITE');
    expect(result.error.message).not.toContain('secret');
    expect(logError).toHaveBeenCalledOnce();
  });

  it('reports channels that still lack a handler', () => {
    const { registry } = setup();
    expect(registry.missingChannels()).toEqual([...ALL_IPC_CHANNELS]);
    for (const channel of ALL_IPC_CHANNELS) registry.register(channel, () => null);
    expect(registry.missingChannels()).toEqual([]);
  });
});
