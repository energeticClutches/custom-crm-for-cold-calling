import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';

/**
 * An independent check of the lists in the built app: 100 rows per page by default, the choices
 * 100/250/500/1000, 1000 rows on one page in every list that pages (Leads, Calls, Follow-ups,
 * Reminders, Meetings), sheet order, sorting and the way back, and blank cells. Synthetic data
 * only, in a temporary data folder.
 */

let workspace: Workspace;
let running: RunningApp | null = null;
const timings: Record<string, unknown> = {};

test.beforeAll(() => {
  workspace = createWorkspace();
});
test.afterAll(async () => {
  await running?.app.close().catch(() => undefined);
  if (process.env['ALD_LISTS_REPORT']) fs.writeFileSync(process.env['ALD_LISTS_REPORT'], JSON.stringify(timings, null, 2));
  workspace.remove();
});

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

const LEADS = 1100;
/** Names are not in alphabetical order, so sorting by name and the file order differ. Every 7th lead has no company, phone or email. */
const nameOf = (i: number) => `Lead ${String((i * 389) % 1100).padStart(4, '0')} N${i}`;

function writeLeads(): string {
  const lines = ['Name,Company,Mobile,Email,Designation'];
  for (let i = 1; i <= LEADS; i++) {
    const blank = i % 7 === 0;
    lines.push([nameOf(i), blank ? '' : `Company ${i % 300}`, blank ? '' : `+91 9${String(i).padStart(9, '0')}`, blank ? '' : `l${i}@example.com`, i % 5 === 0 ? '' : 'Head'].join(','));
  }
  const file = path.join(workspace.filesDir, 'lists.csv');
  fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`);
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

const bodyRows = (page: Page) => page.locator('main table tbody tr');
const pageSizeSelect = (page: Page) => page.getByLabel('Rows per page');

/** Scrolls the main area top to bottom in steps and reports the longest gap between frames. */
async function scrollJank(page: Page): Promise<{ frames: number; worstMs: number; longTasks: number }> {
  return page.evaluate(async () => {
    const main = document.querySelector('main') as HTMLElement;
    let longTasks = 0;
    const observer = new PerformanceObserver((list) => {
      longTasks += list.getEntries().length;
    });
    try {
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      // Not supported: the count stays 0.
    }
    const max = main.scrollHeight - main.clientHeight;
    let worst = 0;
    let frames = 0;
    let last = performance.now();
    await new Promise<void>((done) => {
      const step = () => {
        const now = performance.now();
        worst = Math.max(worst, now - last);
        last = now;
        frames++;
        main.scrollTop += Math.max(60, max / 90);
        if (main.scrollTop >= max) done();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    observer.disconnect();
    main.scrollTop = 0;
    return { frames, worstMs: Math.round(worst), longTasks };
  });
}

const failures: string[] = [];
/** Runs one check; a failure is recorded and the next check still runs. */
async function check(name: string, work: () => Promise<void>): Promise<void> {
  try {
    await test.step(name, work);
  } catch (err) {
    failures.push(`${name}: ${(err as Error).message.split('\n').slice(0, 6).join(' / ')}`);
  }
}

test('lists: sizes, order, sorting, blanks and 1000 rows on every list', async () => {
  test.setTimeout(10 * 60_000);
  await seed();
  await leadsChecks();
  await otherLists();
  expect(failures).toEqual([]);
});

async function seed(): Promise<void> {
  running = await launchApp(workspace);
  const { page } = running;
  await importSheet(running, writeLeads());
  const leads = await api<{ items: { id: number }[]; total: number }>(page, 'leads', 'list', {
    filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'all' },
    sort: { key: 'sheetOrder', direction: 'asc' },
    page: 1,
    pageSize: 1000,
  });
  expect(leads.total).toBe(LEADS);
  const ids = leads.items.map((l) => l.id);
  const started = Date.now();
  await page.evaluate(
    async ({ ids, count }) => {
      const root = (window as unknown as { api: Record<string, Record<string, (i: unknown) => Promise<{ ok: boolean; error: { message: string } }>>> }).api;
      const must = async (p: Promise<{ ok: boolean; error: { message: string } }>) => {
        const r = await p;
        if (!r.ok) throw new Error(r.error.message);
      };
      const now = Date.now();
      for (let i = 0; i < count; i++) {
        const leadId = ids[i % ids.length]!;
        await must(root['calls']!['create']!({ leadId, at: new Date(now - i * 60_000).toISOString(), outcome: i % 2 ? 'DNP' : 'Connected', notes: `call ${i}`, prospectResponse: '', interestLevel: '', nextAction: '', followupRequired: false }));
        await must(root['followups']!['create']!({ leadId, type: 'Call', title: `Follow-up ${i}`, description: '', scheduledAt: new Date(now + (i + 1) * 3_600_000 + 86_400_000).toISOString(), priority: 'Medium', remind: true }));
        await must(root['meetings']!['create']!({ leadId, title: `Meeting ${i}`, at: new Date(now + (i + 1) * 3_600_000 + 2 * 86_400_000).toISOString(), platform: i % 3 ? 'Zoom' : '', link: '', purpose: '', notes: '', status: 'Scheduled', reminder: '60' }));
      }
    },
    { ids: ids.slice(0, 1000).concat(ids.slice(0, 50)), count: 1050 },
  );
  timings['seedSeconds'] = (Date.now() - started) / 1000;
}

function report(key: string, value: unknown) {
  timings[key] = value;
}

async function leadsChecks(): Promise<void> {
  const { page } = running!;
  const names = () => bodyRows(page).locator('td:nth-child(2) a').allInnerTexts();

  await check('Leads: 100 per page by default, choices 100/250/500/1000', async () => {
    await goTo(page, 'My Leads');
    await expect(bodyRows(page)).toHaveCount(100);
    await expect(page.getByText('Showing 1-100 of 1,100')).toBeVisible();
    expect(await pageSizeSelect(page).locator('option').allInnerTexts()).toEqual(['100', '250', '500', '1000']);
    await expect(pageSizeSelect(page)).toHaveValue('100');
  });

  await check('Leads: the file order across pages and sizes', async () => {
    let first = await names();
    expect(first[0]).toBe(nameOf(1));
    expect(first[99]).toBe(nameOf(100));
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Showing 101-200 of 1,100')).toBeVisible();
    expect((await names())[0]).toBe(nameOf(101));
    for (const size of ['250', '500', '1000']) {
      await pageSizeSelect(page).selectOption(size);
      await expect(bodyRows(page)).toHaveCount(Number(size));
      first = await names();
      expect(first[0]).toBe(nameOf(1));
      expect(first[Number(size) - 1]).toBe(nameOf(Number(size)));
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(bodyRows(page)).toHaveCount(100);
    const last = await names();
    expect(last[0]).toBe(nameOf(1001));
    expect(last[99]).toBe(nameOf(1100));
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(bodyRows(page)).toHaveCount(1000);
    report('leads1000', { scroll: await scrollJank(page) });
  });

  await check('Leads: sorting by name, then back to the sheet order', async () => {
    await pageSizeSelect(page).selectOption('100');
    await expect(bodyRows(page)).toHaveCount(100);
    await page.locator('main table thead').getByRole('button', { name: /^Name/ }).first().click();
    await expect.poll(async () => (await names())[0]).not.toBe(nameOf(1));
    const sorted = await names();
    expect(sorted).toEqual([...sorted].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })));
    await page.getByRole('button', { name: 'Back to sheet order' }).click();
    await expect.poll(async () => (await names())[0]).toBe(nameOf(1));
  });

  await check('Leads: blank cells stay blank', async () => {
    await goTo(page, 'My Leads');
    const row = bodyRows(page).filter({ hasText: nameOf(7) });
    await expect(row).toHaveCount(1);
    const cells = await row.locator('td').allInnerTexts();
    report('lead7Cells', cells);
    expect(cells.join('|')).not.toMatch(/Not set|N\/A|—|\bnull\b|undefined/);
  });
}

interface ListCase {
  name: string;
  nav: string;
  total: number;
  prepare?: (page: Page) => Promise<void>;
}

const LISTS: ListCase[] = [
  { name: 'Calls', nav: 'Calls', total: 1050 },
  { name: 'Follow-ups', nav: 'Follow-ups', total: 1050, prepare: async (page) => page.getByRole('tab', { name: /^All\d*$/ }).click() },
  { name: 'Reminders', nav: 'Reminders', total: 2100, prepare: async (page) => page.getByRole('tab', { name: /^All\d*$/ }).click() },
  { name: 'Meetings', nav: 'Meetings', total: 1050, prepare: async (page) => page.getByRole('tab', { name: /^All\d*$/ }).click() },
];

async function otherLists(): Promise<void> {
  const { page } = running!;
  for (const list of LISTS) {
    await check(`${list.name}: 100 by default, 250/500/1000 on offer, 1000 rows stay smooth, the choice stays on screen`, async () => {
      await goTo(page, list.nav);
      await list.prepare?.(page);
      const rows = list.name === 'Reminders' ? page.locator('main [role="tabpanel"] li') : bodyRows(page);
      await expect(rows.first()).toBeVisible();
      await expect(rows).toHaveCount(100);
      expect(await pageSizeSelect(page).locator('option').allInnerTexts()).toEqual(['100', '250', '500', '1000']);
      await expect(pageSizeSelect(page)).toHaveValue('100');
      await expect(page.getByText(new RegExp(`Showing 1-100 of ${list.total.toLocaleString('en-US')}`))).toBeVisible();
      for (const size of ['250', '500']) {
        await pageSizeSelect(page).selectOption(size);
        await expect(rows).toHaveCount(Number(size));
      }
      const t0 = Date.now();
      await pageSizeSelect(page).selectOption('1000');
      await expect(rows).toHaveCount(1000);
      const showMs = Date.now() - t0;
      report(`${list.name}1000`, { showMs, scroll: await scrollJank(page) });
      await expect(pageSizeSelect(page), 'the page-size choice must stay on screen at 1000').toBeVisible({ timeout: 2000 });
      await pageSizeSelect(page).selectOption('100');
      await expect(rows).toHaveCount(100);
    });
  }

  await check('Calls and Meetings: a lead with no company or phone shows no stand-in word', async () => {
    await goTo(page, 'Calls');
    await expect(page).toHaveURL(/#\/calls/);
    const callRow = page.locator('main table tbody tr').filter({ hasText: nameOf(7) }).first();
    const cells = await callRow.locator('td').allInnerTexts();
    report('callsRowLead7', cells);
    expect(cells.join('|')).not.toMatch(/Not set|N\/A|—|\bnull\b|undefined/);
    await goTo(page, 'Meetings');
    await expect(page).toHaveURL(/#\/meetings/);
    await page.getByRole('tab', { name: /^All\d*$/ }).click();
    const text = await page.locator('main table').first().innerText();
    expect(text, 'the Meetings list shows "Not set" for a blank platform').not.toMatch(/Not set/);
  });
}

test('Reminders: after choosing a bigger page than the list, the choice is still there to go back', async () => {
  const own = createWorkspace();
  const app = await launchApp(own);
  try {
    const { page } = app;
    await page.evaluate(async () => {
      const root = (window as unknown as { api: { reminders: { create: (i: unknown) => Promise<{ ok: boolean }> } } }).api;
      for (let i = 0; i < 150; i++) {
        await root.reminders.create({ leadId: null, type: 'General task', title: `Task ${i}`, description: '', at: new Date(Date.now() + (i + 1) * 3_600_000 + 86_400_000).toISOString() });
      }
    });
    await goTo(page, 'Reminders');
    await page.getByRole('tab', { name: /^All\d*$/ }).click();
    await expect(page.getByText('Showing 1-100 of 150')).toBeVisible();
    await pageSizeSelect(page).selectOption('250');
    await expect(page.locator('main [role="tabpanel"] li')).toHaveCount(150);
    await expect(pageSizeSelect(page), 'the "Rows per page" choice disappears once the list fits on one page, so 100 cannot be chosen again').toBeVisible({ timeout: 2000 });
  } finally {
    await app.app.close().catch(() => undefined);
    own.remove();
  }
});
