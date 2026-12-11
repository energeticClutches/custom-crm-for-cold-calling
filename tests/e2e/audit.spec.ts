/// <reference lib="dom" />
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';

/**
 * Final audit: workflows that cross modules, Electron security, offline use and the
 * KI-20 to KI-22 fixes, in the built app with synthetic data in a temp folder.
 */

let workspace: Workspace;
let running: RunningApp | null = null;
/** Every request the page made that is not the app's own file. */
const outside: string[] = [];

test.beforeAll(() => {
  workspace = createWorkspace();
});
test.afterAll(async () => {
  await running?.app.close().catch(() => undefined);
  workspace.remove();
});

type Result = { ok: boolean; data?: unknown; error?: { code: string; message: string } };

/** Calls window.api.<group>.<method>(input) in the page. */
async function api(page: Page, call: string, input?: unknown): Promise<Result> {
  return page.evaluate(
    async ([c, i]) => {
      const [group, method] = (c as string).split('.');
      const g = (window as unknown as { api: Record<string, Record<string, (x?: unknown) => Promise<Result>>> }).api[group!]!;
      return g[method!]!(i);
    },
    [call, input] as const,
  );
}

async function ok<T>(page: Page, call: string, input?: unknown): Promise<T> {
  const r = await api(page, call, input);
  if (!r.ok) throw new Error(`${call} failed: ${JSON.stringify(r.error)}`);
  return r.data as T;
}

const company = (name: string) => ({ id: null, name, website: '', industry: 'Testing', location: '', address: '', description: '' });
const lead = (name: string, mobile: string, companyName: string) => ({
  contactName: name,
  designation: '',
  mobileNumber: mobile,
  alternativeMobile: '',
  email: '',
  linkedinUrl: '',
  leadStatus: 'New',
  leadSource: '',
  assignedDate: '',
  notes: '',
  company: company(companyName),
});

function watchNetwork(r: RunningApp) {
  r.page.on('request', (req) => {
    const u = req.url();
    if (!u.includes('example.invalid') && !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('devtools:')) outside.push(u);
  });
}

test('audit: security, cross-module workflow, KI-20 to KI-22', async () => {
  running = await launchApp(workspace);
  let { page } = running;
  watchNetwork(running);

  await test.step('Electron security settings', async () => {
    const prefs = await running!.app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]!;
      const p = (w.webContents as unknown as { getLastWebPreferences(): Record<string, unknown> | null }).getLastWebPreferences() ?? {};
      return { ci: p.contextIsolation, ni: p.nodeIntegration, sb: p.sandbox, wv: p.webviewTag, url: w.webContents.getURL() };
    });
    expect(prefs.ci).toBe(true);
    expect(prefs.ni).toBe(false);
    expect(prefs.sb).toBe(true);
    expect(prefs.wv).toBeFalsy();
    expect(prefs.url.startsWith('file:')).toBe(true);

    const inPage = await page.evaluate(() => ({
      require: typeof (window as unknown as { require?: unknown }).require,
      process: typeof (window as unknown as { process?: unknown }).process,
      ipc: typeof (window as unknown as { ipcRenderer?: unknown }).ipcRenderer,
      apiFrozen: Object.isFrozen((window as unknown as { api: object }).api),
      groups: Object.keys((window as unknown as { api: object }).api).sort().join(','),
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '',
    }));
    expect(inPage.require).toBe('undefined');
    expect(inPage.process).toBe('undefined');
    expect(inPage.ipc).toBe('undefined');
    expect(inPage.apiFrozen).toBe(true);
    expect(inPage.csp).toContain("default-src 'self'");
    expect(inPage.csp).not.toContain('unsafe-eval');

    // A remote script is refused by the CSP.
    const remoteScript = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const s = document.createElement('script');
          s.src = 'https://example.invalid/x.js';
          s.onload = () => resolve('loaded');
          s.onerror = () => resolve('blocked');
          document.head.appendChild(s);
          setTimeout(() => resolve('timeout'), 3000);
        }),
    );
    expect(remoteScript).toBe('blocked');

    // window.open and navigation to a website do not open or load anything in the app.
    const before = await running!.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await page.evaluate(() => window.open('https://example.invalid/', '_blank'));
    await page.waitForTimeout(1000);
    const after = await running!.app.evaluate(({ BrowserWindow }) => ({
      n: BrowserWindow.getAllWindows().length,
      url: BrowserWindow.getAllWindows()[0]!.webContents.getURL(),
    }));
    expect(after.n).toBe(before);
    expect(after.url.startsWith('file:')).toBe(true);

    // IPC input is validated: a bad call is refused with a plain message, not a stack trace.
    const bad = await api(page, 'leads.setStatus', { ids: ['1; DROP TABLE leads'], status: 'New' });
    expect(bad.ok).toBe(false);
    expect(bad.error?.code).toBe('VALIDATION');
    expect(bad.error?.message ?? '').not.toMatch(/at .*\.js/);
  });

  const now = new Date();
  const iso = (msFromNow: number) => new Date(now.getTime() + msFromNow).toISOString();
  const ids: number[] = [];

  await test.step('set up synthetic leads, calls, follow-up, meeting, activities', async () => {
    for (const [n, m, c] of [
      ['Audit Alpha', '+91 90000 11111', 'Alpha Test Co'],
      ['Audit Beta', '+91 90000 22222', 'Beta Test Co'],
      ['Audit Gamma', '+91 90000 33333', 'Gamma Test Co'],
      ['Audit Delta', '+91 90000 44444', 'Delta Test Co'],
    ] as const) {
      const r = await ok<{ id: number }>(page, 'leads.create', { lead: lead(n, m, c), allowDuplicate: false });
      ids.push(r.id);
    }
    // Duplicate (same mobile, different format) is detected, not saved.
    const dup = await api(page, 'leads.create', { lead: lead('Someone Else', '9000011111', 'Other Test Co'), allowDuplicate: false });
    const dupText = JSON.stringify(dup);
    expect(dupText).toMatch(/duplicate/i);
    const listed = await ok<{ total: number }>(page, 'leads.list', {
      filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active' },
      sort: { key: 'contactName', direction: 'asc' },
      page: 1,
      pageSize: 50,
    });
    expect(listed.total).toBe(4);

    const call = (leadId: number, outcome: string, followupRequired = false) =>
      ok(page, 'calls.create', {
        leadId,
        at: iso(-60_000),
        outcome,
        notes: '',
        prospectResponse: '',
        interestLevel: '',
        nextAction: '',
        followupRequired,
      });
    await call(ids[0]!, 'DNP');
    await call(ids[0]!, 'DNP');
    await call(ids[1]!, 'Connected', true);
    await call(ids[2]!, 'Interested');

    await ok(page, 'followups.create', {
      leadId: ids[1]!,
      type: 'LinkedIn',
      title: 'Audit LinkedIn follow-up',
      description: '',
      scheduledAt: iso(3 * 3600_000),
      priority: 'High',
      remind: true,
    });
    const m = await ok<{ id: number }>(page, 'meetings.create', {
      leadId: ids[2]!,
      title: 'Audit demo meeting',
      at: iso(-30 * 60_000),
      platform: 'Zoom',
      link: '',
      purpose: '',
      notes: '',
      status: 'Completed',
      reminder: 'none',
    });
    expect(m.id).toBeGreaterThan(0);
    // A future meeting, then its outcome recorded as No Show once it is moved into the past is not possible
    // here, so check that an outcome cannot be recorded before the meeting time.
    const future = await ok<{ id: number }>(page, 'meetings.create', {
      leadId: ids[2]!,
      title: 'Audit follow-up meeting',
      at: iso(2 * 3600_000),
      platform: 'Teams',
      link: '',
      purpose: '',
      notes: '',
      status: 'Scheduled',
      reminder: '10',
    });
    const early = await api(page, 'meetings.finish', { id: future.id, status: 'Completed' });
    expect(early.ok).toBe(false);
    expect(early.error?.message).toMatch(/has not happened yet/);
    await ok(page, 'activities.create', { leadId: ids[3]!, type: 'LinkedIn', at: iso(-60_000), summary: 'Connection request', details: '' });
    await ok(page, 'activities.create', { leadId: ids[3]!, type: 'Email', at: iso(-60_000), summary: 'Intro email', details: '' });

    // Bulk status update.
    const bulk = await ok<unknown>(page, 'leads.setStatus', { ids: [ids[0]!, ids[3]!], status: 'Not Interested' });
    expect(JSON.stringify(bulk)).toMatch(/2/);
  });

  await test.step('dashboard figures agree with the records', async () => {
    const d = await ok<{ cards: Record<string, number> }>(page, 'dashboard.get');
    expect(d.cards).toMatchObject({
      totalLeads: 4,
      callsToday: 4,
      dnpToday: 2,
      pendingFollowups: 1,
      overdueFollowups: 0,
      scheduledMeetings: 1,
      linkedinToday: 1,
      emailsToday: 1,
    });
    expect(d.cards['contactedLeads']).toBe(4);

    await goTo(page, 'Dashboard');
    await page.getByRole('button', { name: /DNP calls/ }).click();
    await expect(page).toHaveURL(/outcome=DNP/);
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(3); // header + 2
    await goTo(page, 'Dashboard');
    await page.getByRole('button', { name: /LinkedIn activities/ }).click();
    await expect(page).toHaveURL(/type=LinkedIn/);
    await expect(page.getByText('Connection request')).toBeVisible();
  });

  await test.step('lead status filter shows the bulk-updated leads', async () => {
    await page.evaluate(() => {
      window.location.hash = '#/leads?status=Not%20Interested';
    });
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Alpha' })).toBeVisible();
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Delta' })).toBeVisible();
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Beta' })).toHaveCount(0);
    // Combined with "Had a DNP call", ticked in the page.
    await page.getByLabel('Had a DNP call').click();
    await expect(page).toHaveURL(/dnp=1/);
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Delta' })).toHaveCount(0);
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Alpha' })).toBeVisible();
    await page.getByLabel('Had a DNP call').click();
    await expect(page).not.toHaveURL(/dnp=1/);
    // Two quick changes in a row: both must be kept.
    await page.getByLabel('Meeting scheduled').click();
    await page.getByLabel('Status').first().selectOption('');
    await expect(page).toHaveURL(/meeting=1/);
    await expect(page).not.toHaveURL(/status=/);
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Gamma' })).toBeVisible();
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Alpha' })).toHaveCount(0);
    await page.getByLabel('Meeting scheduled').click();
    await expect(page).not.toHaveURL(/meeting=1/);
    await page.getByLabel('Follow-up pending').click();
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Beta' })).toBeVisible();
    await expect(page.getByRole('table').getByRole('link', { name: 'Audit Gamma' })).toHaveCount(0);
  });

  await test.step('EOD and period report count each record once', async () => {
    const day = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    const eod = await ok<{ metrics: Record<string, number> }>(page, 'reports.eodGet', { date: day });
    expect(eod.metrics).toMatchObject({ calls: 4, dnp: 2, linkedin: 1, emails: 1, meetingsCompleted: 1, newLeads: 4 });

    await goTo(page, 'Reports');
    await page.evaluate(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => {
        (window as unknown as { printed: number }).printed++;
      };
    });
    await page.getByRole('button', { name: /Print/ }).first().click();
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  });

  await test.step('KI-22: renaming to a removed name still on leads is refused', async () => {
    await ok(page, 'settings.listAdd', { list: 'lead_statuses', value: 'AuditWarm' });
    await ok(page, 'leads.setStatus', { ids: [ids[1]!], status: 'AuditWarm' });
    await ok(page, 'settings.listRemove', { list: 'lead_statuses', value: 'AuditWarm' });
    await ok(page, 'settings.listAdd', { list: 'lead_statuses', value: 'AuditCold' });
    await ok(page, 'leads.setStatus', { ids: [ids[2]!], status: 'AuditCold' });
    const r = await api(page, 'settings.listRename', { list: 'lead_statuses', from: 'AuditCold', to: 'auditwarm' });
    expect(r.ok).toBe(false);
    expect(r.error?.code).toBe('CONFLICT');
    expect(r.error?.message).toMatch(/merge/);
  });

  const backups = path.join(workspace.filesDir, 'backups');
  fs.mkdirSync(backups);

  await test.step('KI-20: restore from a read-only backup, then restart', async () => {
    await chooseNext(running!, backups);
    await ok(page, 'backup.create');
    const file = path.join(backups, fs.readdirSync(backups)[0]!);
    fs.chmodSync(file, 0o444);
    // A change made after the backup, which the restore must undo.
    await ok(page, 'leads.create', { lead: lead('Audit After Backup', '+91 90000 55555', 'After Test Co'), allowDuplicate: false });

    await goTo(page, 'Settings');
    await chooseNext(running!, file);
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    const confirm = page.getByRole('dialog', { name: 'Replace your data with this backup?' });
    await expect(confirm).toContainText('4 leads');
    await confirm.getByRole('button', { name: 'Restore backup' }).click();
    await page.getByRole('dialog', { name: 'Backup restored' }).getByRole('button', { name: 'Continue' }).click();

    const left = fs.readdirSync(workspace.dataDir).filter((f) => /restore|staging/i.test(f));
    expect(left).toEqual([]);

    expect(running!.errors).toEqual([]);
    await running!.app.close();
    running = await launchApp(workspace);
    page = running.page;
    watchNetwork(running);
    const d = await ok<{ cards: Record<string, number> }>(page, 'dashboard.get');
    expect(d.cards['totalLeads']).toBe(4);
    expect(d.cards['dnpToday']).toBe(2);
    const fu = await ok<{ total: number }>(page, 'followups.list', {
      view: 'pending',
      leadId: null,
      search: '',
      type: '',
      priority: '',
      page: 1,
      pageSize: 20,
    });
    expect(fu.total).toBe(1);
    fs.chmodSync(file, 0o666);
  });

  await test.step('offline: the app made no request outside itself', async () => {
    // Navigating the window to a website is refused (last, as it leaves a pending navigation).
    await page.evaluate(() => {
      window.location.href = 'https://example.invalid/';
    }).catch(() => undefined);
    await page.waitForTimeout(1000);
    const url = await running!.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getURL());
    expect(url.startsWith('file:')).toBe(true);
    expect(outside).toEqual([]);
    expect(running!.errors).toEqual([]);
  });
});
