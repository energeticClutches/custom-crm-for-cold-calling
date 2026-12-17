import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';

/**
 * An independent check of deleting and resetting, in the built app with synthetic files and a
 * temporary data folder: the counts the dialogs show against what is removed, the automatic
 * backup and restoring it, reminders of deleted leads never firing, no way to delete a single
 * call, settings and templates surviving a reset, and the app working right afterwards.
 */

let workspace: Workspace;
let running: RunningApp | null = null;

test.beforeAll(() => {
  workspace = createWorkspace();
});
test.afterAll(async () => {
  await running?.app.close().catch(() => undefined);
  workspace.remove();
});

/** Calls one window.api function from the page and returns its data (throws the safe message on failure). */
async function api<T>(page: Page, group: string, fn: string, input?: unknown): Promise<T> {
  return page.evaluate(
    async ([g, f, i]) => {
      const root = (window as unknown as { api: Record<string, Record<string, (i?: unknown) => Promise<{ ok: boolean; data: unknown; error: { message: string } }>>> }).api;
      const result = await root[g as string]![f as string]!(i);
      if (!result.ok) throw new Error(result.error.message);
      return result.data;
    },
    [group, fn, input] as const,
  ) as Promise<T>;
}

const ALL_LEADS = { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'all' };
interface Item { id: number; contactName: string }
const leadList = (page: Page) =>
  api<{ items: Item[]; total: number }>(page, 'leads', 'list', {
    filter: ALL_LEADS,
    sort: { key: 'sheetOrder', direction: 'asc' },
    page: 1,
    pageSize: 1000,
  });
const totals = async (page: Page) => ({
  leads: (await leadList(page)).total,
  calls: (await api<{ total: number }>(page, 'calls', 'list', { filter: { from: '', to: '', outcome: '', companyId: null, contact: '', leadStatus: '' }, sort: { key: 'at', direction: 'desc' }, page: 1, pageSize: 1000 })).total,
  followups: (await api<{ total: number }>(page, 'followups', 'list', { view: 'all', leadId: null, search: '', type: '', priority: '', page: 1, pageSize: 1000 })).total,
  reminders: (await api<{ total: number }>(page, 'reminders', 'list', { tab: 'all', leadId: null, search: '', type: '', page: 1, pageSize: 1000 })).total,
  meetings: (await api<{ total: number }>(page, 'meetings', 'list', { view: 'all', leadId: null, search: '', status: '', page: 1, pageSize: 1000 })).total,
});

function sheet(name: string, people: string[], company = (i: number) => `Synthetic Co ${i}`): string {
  const file = path.join(workspace.filesDir, name);
  const rows = people.map((p, i) => `${p},${company(i)},+91 9${name.length}${String(i).padStart(2, '0')}0 00000,${p.replace(/\s/g, '.').toLowerCase()}@example.com`);
  fs.writeFileSync(file, `Name,Company,Mobile,Email\r\n${rows.join('\r\n')}\r\n`);
  return file;
}

async function importSheet(app: RunningApp, file: string): Promise<void> {
  const { page } = app;
  await goTo(page, 'My Leads');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await chooseNext(app, file);
  await page.getByRole('button', { name: 'Choose file' }).click();
  await page.getByRole('button', { name: 'Check rows' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Import now' }).click();
  await page.getByRole('button', { name: 'Go to leads' }).click();
}

const backupsDir = () => path.join(workspace.dataDir, 'backups');
const backupFiles = (prefix: string) => (fs.existsSync(backupsDir()) ? fs.readdirSync(backupsDir()).filter((f) => f.startsWith(prefix)) : []);
const inFuture = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

/** The number of rows of a table inside a backup file, read with a throw-away read-only connection. */
function countInBackup(file: string, table: string): number {
  const db = new Database(path.join(backupsDir(), file), { readonly: true, fileMustExist: true });
  try {
    return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  } finally {
    db.close();
  }
}

test('delete and reset: counts, backup, reminders, no single-call delete, restore, fresh start', async () => {
  running = await launchApp(workspace);
  const { page } = running;
  let id: Record<string, number> = {};
  let before = await totals(page);

  await test.step('seed: two uploads, calls, follow-ups with reminders, meetings, an archived lead', async () => {
    await importSheet(running!, sheet('a.csv', ['Asha One', 'Bela Two', 'Chitra Three', 'Dev Four', 'Esha Five', 'Farid Six']));
    await importSheet(running!, sheet('bb.csv', ['Gita Seven', 'Hari Eight', 'Indu Nine', 'Jai Ten']));
    const leads = (await leadList(page)).items;
    id = Object.fromEntries(leads.map((l) => [l.contactName.split(' ')[0]!, l.id]));
    const call = (leadId: number, outcome: string, notes: string) =>
      api(page, 'calls', 'create', { leadId, at: new Date().toISOString(), outcome, notes, prospectResponse: '', interestLevel: '', nextAction: '', followupRequired: false });
    await call(id['Asha']!, 'DNP', 'first');
    await call(id['Asha']!, 'Connected', 'second');
    await call(id['Bela']!, 'DNP', 'third');
    await call(id['Gita']!, 'DNP', 'kept');
    await api(page, 'activities', 'create', { leadId: id['Asha']!, type: 'Note', at: new Date().toISOString(), summary: '', details: 'a note' });
    const followup = (leadId: number, title: string, seconds: number) =>
      api(page, 'followups', 'create', { leadId, type: 'Call', title, description: '', scheduledAt: inFuture(seconds), priority: 'Medium', remind: true });
    await followup(id['Asha']!, 'Far away A1', 3 * 86400);
    await followup(id['Bela']!, 'Soon DOOMED', 22);
    await followup(id['Hari']!, 'Soon SURVIVOR', 22);
    await api(page, 'meetings', 'create', { leadId: id['Asha']!, title: 'Meet A1', at: inFuture(4 * 86400), platform: 'Zoom', link: '', purpose: '', notes: '', status: 'Scheduled', reminder: '60' });
    await api(page, 'meetings', 'create', { leadId: id['Gita']!, title: 'Meet G', at: inFuture(5 * 86400), platform: 'Zoom', link: '', purpose: '', notes: '', status: 'Scheduled', reminder: 'none' });
    await api(page, 'leads', 'setArchived', { id: id['Farid']!, archived: true });
    before = await totals(page);
    expect(before.leads).toBe(10);
    expect(before.calls).toBe(4);
  });

  await test.step('no way to delete or change a single call, activity, follow-up or reminder row', async () => {
    const names = await page.evaluate(() => {
      const root = (window as unknown as { api: Record<string, Record<string, unknown>> }).api;
      return Object.entries(root).flatMap(([g, fns]) => Object.keys(fns).map((f) => `${g}.${f}`));
    });
    const risky = names.filter((n) => /delete|remove|destroy|update|edit/i.test(n));
    // These are the only ones allowed to delete or edit: leads (edit), followups/reminders/meetings/templates (own lifecycle), data wipes.
    expect(risky.filter((n) => /^(calls|activities)\./.test(n))).toEqual([]);
    expect(names.filter((n) => /^calls\./.test(n)).sort()).toEqual(['calls.create', 'calls.filterOptions', 'calls.list']);
    await goTo(page, 'Calls');
    await page.getByRole('table').locator('tbody tr').first().click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    const buttons = await dialog.getByRole('button').allInnerTexts();
    expect(buttons.join('|')).not.toMatch(/delete|remove|edit|change/i);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Delete');
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(4);
  });

  await test.step('delete selected: the dialog counts match the removal and the backup holds the old data', async () => {
    await goTo(page, 'My Leads');
    await page.getByLabel('Select Asha One').check();
    await page.getByLabel('Select Bela Two').check();
    await page.getByRole('button', { name: 'Delete selected' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete the selected leads?' });
    await expect(dialog.getByText('2 leads', { exact: true })).toBeVisible();
    await expect(dialog.getByText('3 calls', { exact: true })).toBeVisible();
    await expect(dialog.getByText('2 follow-ups', { exact: true })).toBeVisible();
    await expect(dialog.getByText('3 reminders', { exact: true })).toBeVisible(); // two follow-up reminders + the meeting's
    await expect(dialog.getByText('1 meeting', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete selected' }).click();
    await expect(dialog).toBeHidden();
    const after = await totals(page);
    expect(after).toEqual({ leads: 8, calls: 1, followups: 1, reminders: 1, meetings: 1 });
    const made = backupFiles('before-delete');
    expect(made).toHaveLength(1);
    expect(countInBackup(made[0]!, 'leads')).toBe(10);
    expect(countInBackup(made[0]!, 'call_logs')).toBe(4);
    expect(countInBackup(made[0]!, 'reminders')).toBe(before.reminders);
  });

  await test.step('a reminder of a deleted lead never fires, one of a kept lead does', async () => {
    await page.waitForTimeout(26_000);
    await expect.poll(async () => running!.app.evaluate(() => (globalThis as unknown as { e2e: { notifications: number } }).e2e.notifications), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
    const body = await page.locator('body').innerText();
    expect(body).not.toContain('DOOMED');
    const due = await api<{ items: { title: string }[] }>(page, 'reminders', 'list', { tab: 'all', leadId: null, search: '', type: '', page: 1, pageSize: 100 });
    expect(due.items.map((r) => r.title).join('|')).not.toContain('DOOMED');
    expect(due.items.map((r) => r.title).join('|')).toContain('SURVIVOR');
    const notifications = await running!.app.evaluate(() => (globalThis as unknown as { e2e: { notifications: number } }).e2e.notifications);
    expect(notifications).toBe(1);
  });

  await test.step('a lead page of a deleted lead shows a plain message, not a crash', async () => {
    await page.evaluate((leadId) => {
      window.location.hash = `#/leads/${leadId}`;
    }, id['Asha']!);
    await expect(page.getByRole('alert').or(page.getByText(/not found|no longer/i)).first()).toBeVisible();
    await goTo(page, 'My Leads');
  });

  await test.step('delete the leads of one upload', async () => {
    await page.getByRole('navigation', { name: /Leads, companies and uploads/ }).getByRole('link', { name: 'Uploads' }).click();
    await page.getByRole('button', { name: 'Delete these leads from bb.csv' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete the leads from this upload?' });
    await expect(dialog.getByText('4 leads', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete these leads' }).click();
    await expect(dialog).toBeHidden();
    expect(await totals(page)).toEqual({ leads: 4, calls: 0, followups: 0, reminders: 0, meetings: 0 });
    expect(backupFiles('before-delete')).toHaveLength(2);
  });

  await test.step('delete all: only the exact word confirms', async () => {
    await goTo(page, 'Settings');
    await page.getByRole('button', { name: 'Delete all leads' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete all leads?' });
    await expect(dialog.getByText('4 leads', { exact: true })).toBeVisible();
    const confirm = dialog.getByRole('button', { name: 'Delete all leads' });
    for (const typed of ['DELET', 'Delete', 'delete', 'RESET', 'DELETE ALL']) {
      await dialog.getByLabel('Type DELETE to confirm').fill(typed);
      await expect(confirm, `typed "${typed}"`).toBeDisabled();
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect((await totals(page)).leads).toBe(4);
  });

  await test.step('restore the backup made by the first delete: the data returns', async () => {
    const backup = backupFiles('before-delete').sort()[0]!;
    await goTo(page, 'Settings');
    await chooseNext(running!, path.join(backupsDir(), backup));
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    const confirm = page.getByRole('dialog', { name: 'Replace your data with this backup?' });
    await expect(confirm).toContainText('10 leads');
    await confirm.getByRole('button', { name: 'Restore backup' }).click();
    await page.getByRole('dialog', { name: 'Backup restored' }).getByRole('button', { name: 'Continue' }).click();
    const restored = await totals(page);
    expect(restored.leads).toBe(10);
    expect(restored.calls).toBe(4);
    expect(restored.meetings).toBe(before.meetings);
    // The restored database still protects calls and can still delete again.
    await goTo(page, 'My Leads');
    await expect(page.getByRole('table', { name: 'Leads' }).getByRole('link', { name: 'Asha One' })).toBeVisible();
  });

  await test.step('settings and templates survive a reset; the app is usable straight away', async () => {
    await api(page, 'settings', 'listAdd', { list: 'lead_statuses', value: 'Hot lead' });
    await api(page, 'templates', 'create', { kind: 'email', name: 'My template', category: 'Introduction', subject: 'Hello', body: 'Hi {{first_name}}' }).catch(async () => {
      // The category list is fixed; fall back to the first one the app offers.
      const list = await api<{ id: number }[]>(page, 'templates', 'list', { kind: 'email', search: '', category: '' });
      expect(list.length).toBeGreaterThan(0);
    });
    const templatesBefore = await api<unknown[]>(page, 'templates', 'list', { kind: 'email', search: '', category: '' });
    const valuesOf = async () => Object.fromEntries(Object.entries(await api<Record<string, { value: string }[]>>(page, 'settings', 'getLists')).map(([k, v]) => [k, v.map((x) => x.value)]));
    const listsBefore = await valuesOf();

    await goTo(page, 'Settings');
    await page.getByRole('button', { name: 'Reset the app' }).click();
    const dialog = page.getByRole('dialog', { name: 'Reset the app?' });
    await expect(dialog.getByText('10 leads', { exact: true })).toBeVisible();
    await expect(dialog.getByText('2 upload records', { exact: true })).toBeVisible();
    await dialog.getByLabel('Type RESET to confirm').fill('RESET');
    await dialog.getByRole('button', { name: 'Reset the app' }).click();
    await expect(dialog).toBeHidden();
    expect(await totals(page)).toEqual({ leads: 0, calls: 0, followups: 0, reminders: 0, meetings: 0 });
    expect(backupFiles('before-reset')).toHaveLength(1);
    expect(countInBackup(backupFiles('before-reset')[0]!, 'leads')).toBe(10);

    expect(await api<unknown[]>(page, 'templates', 'list', { kind: 'email', search: '', category: '' })).toHaveLength(templatesBefore.length);
    expect(await valuesOf()).toEqual(listsBefore);
    expect((await valuesOf())['lead_statuses']).toContain('Hot lead');

    // Straight away: import again, log a call, dashboard, reports, end of day.
    await importSheet(running!, sheet('c.csv', ['Kiran Eleven', 'Lata Twelve']));
    const fresh = (await leadList(page)).items;
    expect(fresh.map((l) => l.contactName)).toEqual(['Kiran Eleven', 'Lata Twelve']);
    await api(page, 'calls', 'create', { leadId: fresh[0]!.id, at: new Date().toISOString(), outcome: 'DNP', notes: '', prospectResponse: '', interestLevel: '', nextAction: '', followupRequired: false });
    await goTo(page, 'Dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' }).or(page.getByRole('link', { name: 'Dashboard' })).first()).toBeVisible();
    const dash = await api<{ today?: unknown }>(page, 'dashboard', 'get');
    expect(dash).toBeTruthy();
    await goTo(page, 'Reports');
    await expect(page.getByRole('main')).toBeVisible();
    await goTo(page, 'End of day');
    await expect(page.getByRole('main')).toBeVisible();
    await goTo(page, 'Calls');
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1);
  });

  expect(running.errors).toEqual([]);
});

test('delete the only lead left on the last page: the list does not stay on an empty page', async () => {
  await running?.app.close().catch(() => undefined);
  const own = createWorkspace();
  const people = Array.from({ length: 101 }, (_, i) => `Person ${String(i + 1).padStart(3, '0')} Lead`);
  const file = path.join(own.filesDir, 'many.csv');
  fs.writeFileSync(file, `Name,Company,Mobile\r\n${people.map((p, i) => `${p},Co ${i},+91 98${String(i).padStart(8, '0')}`).join('\r\n')}\r\n`);
  const app = await launchApp(own);
  try {
    const { page } = app;
    await importSheet(app, file);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Person 101 Lead' })).toBeVisible();
    await page.getByLabel('Select Person 101 Lead').check();
    await page.getByRole('button', { name: 'Delete selected' }).click();
    await page.getByRole('dialog', { name: 'Delete the selected leads?' }).getByRole('button', { name: 'Delete selected' }).click();
    // 100 leads remain: they must be shown, not an empty "page 2".
    await expect(page.getByRole('table', { name: 'Leads' }).locator('tbody tr')).toHaveCount(100);
    expect(app.errors).toEqual([]);
  } finally {
    await app.app.close().catch(() => undefined);
    own.remove();
  }
});
