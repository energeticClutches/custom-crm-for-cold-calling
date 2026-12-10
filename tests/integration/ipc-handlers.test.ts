import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAppIpc } from '../../electron/ipc/app.ipc';
import { createIpcRegistry, type IpcEventLike } from '../../electron/ipc/registry';
import { registerSettingsIpc } from '../../electron/ipc/settings.ipc';
import { setSetting } from '../../database/repositories/settings.repository';
import { ALL_IPC_CHANNELS, IPC_CHANNELS } from '../../shared/constants/ipc';
import { DEFAULT_SETTINGS } from '../../shared/constants/settings';
import type { AppInfo } from '../../shared/types/api';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/** The real handlers registered at startup, wired to a temporary database. */
type Listener = (event: IpcEventLike, ...args: unknown[]) => Promise<unknown>;

const trusted: IpcEventLike = { senderFrame: { url: 'file:///app/index.html', parent: null } };
let t: TestDatabase;
let handlers: Map<string, Listener>;
let openFolder: ReturnType<typeof vi.fn<(folder: string) => Promise<string>>>;
let missing: () => string[];

beforeEach(() => {
  t = createTestDatabase();
  handlers = new Map();
  openFolder = vi.fn<(folder: string) => Promise<string>>().mockResolvedValue('');
  const registry = createIpcRegistry({
    ipcMain: { handle: (channel, listener) => void handlers.set(channel, listener as Listener) },
    isTrustedSender: (url) => url === 'file:///app/index.html',
    logError: () => {},
  });
  registerAppIpc(registry, { getInfo: () => ({ dataFolder: t.dir }) as AppInfo, openFolder });
  registerSettingsIpc(registry, t.db);
  missing = registry.missingChannels;
});
afterEach(() => t.cleanup());

const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(trusted, ...args);

describe('registered IPC handlers', () => {
  it('cover every allow-listed channel and nothing else', () => {
    expect(missing()).toEqual([]);
    expect([...handlers.keys()].sort()).toEqual([...ALL_IPC_CHANNELS].sort());
  });

  it('reject any payload on every channel', async () => {
    for (const channel of ALL_IPC_CHANNELS) {
      for (const payload of [null, {}, [], '', 'C:\\Windows', 0, true]) {
        await expect(call(channel, payload)).resolves.toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
      }
    }
    expect(openFolder).not.toHaveBeenCalled();
  });

  it("only ever open the app's own data folder", async () => {
    await expect(call(IPC_CHANNELS.appOpenDataFolder, 'C:\\Windows')).resolves.toMatchObject({ ok: false });
    await expect(call(IPC_CHANNELS.appOpenDataFolder)).resolves.toEqual({ ok: true, data: null });
    expect(openFolder.mock.calls).toEqual([[t.dir]]);
  });

  it('give a readable message when the folder cannot be opened', async () => {
    openFolder.mockResolvedValue('Failed to open path');
    await expect(call(IPC_CHANNELS.appOpenDataFolder)).resolves.toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'The data folder could not be opened.' },
    });
  });

  it('return the settings stored in the database', async () => {
    await expect(call(IPC_CHANNELS.settingsGetAll)).resolves.toEqual({ ok: true, data: DEFAULT_SETTINGS });
    setSetting(t.db, 'lead_statuses', ['New', 'Custom']);
    await expect(call(IPC_CHANNELS.settingsGetAll)).resolves.toMatchObject({
      data: { lead_statuses: ['New', 'Custom'] },
    });
  });

  it('hide database errors from the renderer', async () => {
    t.db.exec('DROP TABLE settings');
    const result = (await call(IPC_CHANNELS.settingsGetAll)) as { ok: false; error: { message: string } };
    expect(result.ok).toBe(false);
    expect(result.error.message).not.toMatch(/sqlite|no such table/i);
  });
});
