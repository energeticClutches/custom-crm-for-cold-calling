import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAppIpc } from '../../electron/ipc/app.ipc';
import { registerBackupIpc } from '../../electron/ipc/backup.ipc';
import { registerCallsIpc } from '../../electron/ipc/calls.ipc';
import { registerCompaniesIpc } from '../../electron/ipc/companies.ipc';
import { registerDeletionIpc } from '../../electron/ipc/deletion.ipc';
import { registerFollowupsIpc } from '../../electron/ipc/followups.ipc';
import type { FileDialogs } from '../../electron/ipc/dialogs';
import { registerImportIpc } from '../../electron/ipc/import.ipc';
import { registerLeadsIpc } from '../../electron/ipc/leads.ipc';
import { registerMeetingsIpc } from '../../electron/ipc/meetings.ipc';
import { registerReportsIpc } from '../../electron/ipc/reports.ipc';
import { registerTemplatesIpc } from '../../electron/ipc/templates.ipc';
import { ipcInputSchemas } from '../../shared/schemas/ipc';
import { leadInput } from '../helpers/lead-input';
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
let dialogs: {
  chooseImportFile: ReturnType<typeof vi.fn<FileDialogs['chooseImportFile']>>;
  chooseSaveFile: ReturnType<typeof vi.fn<FileDialogs['chooseSaveFile']>>;
  chooseBackupFolder: ReturnType<typeof vi.fn<FileDialogs['chooseBackupFolder']>>;
  chooseBackupFile: ReturnType<typeof vi.fn<FileDialogs['chooseBackupFile']>>;
};

beforeEach(() => {
  t = createTestDatabase();
  handlers = new Map();
  openFolder = vi.fn<(folder: string) => Promise<string>>().mockResolvedValue('');
  const registry = createIpcRegistry({
    ipcMain: { handle: (channel, listener) => void handlers.set(channel, listener as Listener) },
    isTrustedSender: (url) => url === 'file:///app/index.html',
    logError: () => {},
  });
  registerAppIpc(registry, { getInfo: () => ({ dataFolder: t.dir }) as AppInfo, openFolder, logPageError: () => {} });
  registerSettingsIpc(registry, t.db);
  dialogs = {
    chooseImportFile: vi.fn<FileDialogs['chooseImportFile']>().mockResolvedValue(null),
    chooseSaveFile: vi.fn<FileDialogs['chooseSaveFile']>().mockResolvedValue(null),
    chooseBackupFolder: vi.fn<FileDialogs['chooseBackupFolder']>().mockResolvedValue(null),
    chooseBackupFile: vi.fn<FileDialogs['chooseBackupFile']>().mockResolvedValue(null),
  };
  registerBackupIpc(registry, dialogs, {
    create: () => ({ filePath: '' }),
    prepare: () => {
      throw new Error('not used');
    },
    restore: () => ({ safetyCopyPath: '' }),
  });
  registerLeadsIpc(registry, t.db, dialogs);
  registerCompaniesIpc(registry, t.db);
  registerMeetingsIpc(registry, t.db);
  registerTemplatesIpc(registry, t.db, () => {});
  registerImportIpc(registry, t.db, dialogs);
  registerReportsIpc(registry, t.db, dialogs);
  registerCallsIpc(registry, t.db);
  registerFollowupsIpc(registry, t.db);
  registerDeletionIpc(registry, t.db, { backupDir: path.join(t.dir, 'backups') });
  missing = registry.missingChannels;
});
afterEach(() => t.cleanup());

const filter = { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active' };
const sort = { key: 'contactName', direction: 'asc' };

const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(trusted, ...args);

describe('registered IPC handlers', () => {
  it('cover every allow-listed channel and nothing else', () => {
    expect(missing()).toEqual([]);
    expect([...handlers.keys()].sort()).toEqual([...ALL_IPC_CHANNELS].sort());
  });

  it('reject junk payloads on every channel', async () => {
    for (const channel of ALL_IPC_CHANNELS) {
      for (const payload of [null, {}, [], '', 'C:\\Windows', 0, true, { path: 'C:\\Windows' }]) {
        await expect(call(channel, payload)).resolves.toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
      }
    }
    expect(openFolder).not.toHaveBeenCalled();
    expect(dialogs.chooseImportFile).not.toHaveBeenCalled();
    expect(dialogs.chooseSaveFile).not.toHaveBeenCalled();
  });

  it('take no payload at all where none is expected', () => {
    const none = ALL_IPC_CHANNELS.filter((c) => ipcInputSchemas[c].safeParse(undefined).success);
    expect(none.sort()).toEqual(
      [
        IPC_CHANNELS.appGetInfo,
        IPC_CHANNELS.backupChoose,
        IPC_CHANNELS.backupCreate,
        IPC_CHANNELS.settingsGetLists,
        IPC_CHANNELS.dashboardGet,
        IPC_CHANNELS.appOpenDataFolder,
        IPC_CHANNELS.settingsGetAll,
        IPC_CHANNELS.leadsFilterOptions,
        IPC_CHANNELS.companiesOptions,
        IPC_CHANNELS.importSelectFile,
        IPC_CHANNELS.callsFilterOptions,
        IPC_CHANNELS.followupsTypeOptions,
        IPC_CHANNELS.remindersSummary,
        IPC_CHANNELS.importBatchesList,
        IPC_CHANNELS.dataDeleteAllPreview,
        IPC_CHANNELS.dataResetPreview,
      ].sort(),
    );
  });

  it('create a lead and list it', async () => {
    await expect(call(IPC_CHANNELS.leadsCreate, { lead: leadInput(), allowDuplicate: false })).resolves.toMatchObject({
      ok: true,
      data: { status: 'saved' },
    });
    await expect(call(IPC_CHANNELS.leadsList, { filter, sort, page: 1, pageSize: 25 })).resolves.toMatchObject({
      ok: true,
      data: { total: 1 },
    });
  });

  it('lists with a page of up to 1000 leads in sheet order and refuses a larger page', async () => {
    await call(IPC_CHANNELS.leadsCreate, { lead: leadInput(), allowDuplicate: false });
    const sheetOrder = { key: 'sheetOrder', direction: 'asc' };
    for (const pageSize of [100, 250, 500, 1000]) {
      await expect(call(IPC_CHANNELS.leadsList, { filter, sort: sheetOrder, page: 1, pageSize })).resolves.toMatchObject({
        ok: true,
        data: { total: 1, pageSize },
      });
    }
    await expect(call(IPC_CHANNELS.leadsList, { filter, sort: sheetOrder, page: 1, pageSize: 1001 })).resolves.toMatchObject({
      ok: false,
    });
    await expect(
      call(IPC_CHANNELS.callsList, {
        filter: { from: '', to: '', outcome: '', companyId: null, contact: '', leadStatus: '' },
        sort: { key: 'at', direction: 'desc' },
        page: 1,
        pageSize: 1001,
      }),
    ).resolves.toMatchObject({ ok: false });
  });

  it('log a call through IPC and list it, with no channel that could change it', async () => {
    await call(IPC_CHANNELS.leadsCreate, { lead: leadInput(), allowDuplicate: false });
    const input = {
      leadId: 1,
      at: new Date().toISOString(),
      outcome: 'DNP',
      notes: '',
      prospectResponse: '',
      interestLevel: '',
      nextAction: '',
      followupRequired: false,
    };
    await expect(call(IPC_CHANNELS.callsCreate, input)).resolves.toEqual({ ok: true, data: { id: 1 } });
    // An id in the payload is rejected, so an existing record cannot be targeted.
    await expect(call(IPC_CHANNELS.callsCreate, { ...input, id: 1 })).resolves.toMatchObject({ ok: false });
    await expect(
      call(IPC_CHANNELS.callsList, {
        filter: { from: '', to: '', outcome: '', companyId: null, contact: '', leadStatus: '' },
        sort: { key: 'at', direction: 'desc' },
        page: 1,
        pageSize: 25,
      }),
    ).resolves.toMatchObject({ ok: true, data: { total: 1 } });
    expect(ALL_IPC_CHANNELS.filter((c) => c.startsWith('calls:'))).toEqual([
      'calls:list',
      'calls:create',
      'calls:filter-options',
    ]);
  });

  it('report invalid lead fields by name', async () => {
    await expect(
      call(IPC_CHANNELS.leadsCreate, { lead: leadInput({ contactName: '', email: 'x' }), allowDuplicate: false }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', fieldErrors: { 'lead.contactName': expect.any(String), 'lead.email': expect.any(String) } },
    });
  });

  it('never take a file path from the renderer, and do nothing when a dialog is cancelled', async () => {
    await expect(call(IPC_CHANNELS.importSelectFile, 'C:\\secret.csv')).resolves.toMatchObject({ ok: false });
    await expect(call(IPC_CHANNELS.importSelectFile)).resolves.toEqual({ ok: true, data: null });

    await call(IPC_CHANNELS.leadsCreate, { lead: leadInput(), allowDuplicate: false });
    const request = { format: 'csv', ids: null, filter, sort };
    await expect(call(IPC_CHANNELS.leadsExport, { ...request, filePath: 'C:\\x.csv' })).resolves.toMatchObject({
      ok: false,
    });
    await expect(call(IPC_CHANNELS.leadsExport, request)).resolves.toEqual({ ok: true, data: null });

    const target = path.join(t.dir, 'chosen.csv');
    dialogs.chooseSaveFile.mockResolvedValue(target);
    await expect(call(IPC_CHANNELS.leadsExport, request)).resolves.toEqual({
      ok: true,
      data: { filePath: target, count: 1 },
    });
    expect(fs.readFileSync(target, 'utf8')).toContain('Asha Verma');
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

describe('follow-up and reminder IPC', () => {
  it('creates a follow-up with a reminder through the handlers and refuses bad times', async () => {
    const lead = (await call(IPC_CHANNELS.leadsCreate, { lead: leadInput(), allowDuplicate: false })) as {
      data: { id: number };
    };
    const base = {
      leadId: lead.data.id,
      type: 'Call',
      title: 'Synthetic follow-up',
      description: '',
      priority: 'Medium',
      remind: true,
    };
    const later = new Date(Date.now() + 3_600_000).toISOString();
    await expect(call(IPC_CHANNELS.followupsCreate, { ...base, scheduledAt: later })).resolves.toMatchObject({ ok: true });
    await expect(
      call(IPC_CHANNELS.followupsCreate, { ...base, scheduledAt: '2020-01-01T00:00:00.000Z' }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'VALIDATION', message: 'Choose a time in the future.' } });
    await expect(call(IPC_CHANNELS.followupsCreate, { ...base, scheduledAt: 'tomorrow' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    await expect(call(IPC_CHANNELS.remindersSummary)).resolves.toMatchObject({
      ok: true,
      data: { attention: 0, counts: { upcoming: 1 } },
    });
    await expect(call(IPC_CHANNELS.remindersSnooze, { id: 1, option: '5m' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
  });

  it('delete leads through IPC: preview, then back up and remove; a wrong word changes nothing', async () => {
    await call(IPC_CHANNELS.leadsCreate, { lead: leadInput(), allowDuplicate: false });
    await call(IPC_CHANNELS.leadsCreate, { lead: leadInput({ contactName: 'Bela Rao' }), allowDuplicate: true });
    const count = () => (t.db.prepare('SELECT COUNT(*) AS n FROM leads').get() as { n: number }).n;

    await expect(call(IPC_CHANNELS.leadsDeletePreview, { ids: [1] })).resolves.toMatchObject({
      ok: true,
      data: { leads: 1, calls: 0 },
    });
    await expect(call(IPC_CHANNELS.dataDeleteAll, { confirm: 'delete' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    await expect(call(IPC_CHANNELS.dataReset, { confirm: 'DELETE' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    expect(count()).toBe(2);

    const deleted = (await call(IPC_CHANNELS.leadsDelete, { ids: [1] })) as {
      ok: true;
      data: { removed: { leads: number }; backupPath: string };
    };
    expect(deleted.ok).toBe(true);
    expect(deleted.data.removed.leads).toBe(1);
    expect(fs.existsSync(deleted.data.backupPath)).toBe(true);
    expect(count()).toBe(1);

    await expect(call(IPC_CHANNELS.importBatchesList)).resolves.toEqual({ ok: true, data: [] });
    await expect(call(IPC_CHANNELS.importBatchDelete, { batchId: 5 })).resolves.toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
    await expect(call(IPC_CHANNELS.dataReset, { confirm: 'RESET' })).resolves.toMatchObject({
      ok: true,
      data: { removed: { leads: 1, companies: 0 } },
    });
    expect(count()).toBe(0);
  });
});
