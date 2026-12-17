import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';
import { BAD_FILES, CASES, LIMIT_CASES, type Expected, type SheetCase } from './import-sheets';

/**
 * Imports synthetic sheets from different tools through the real wizard of the built app and
 * checks every saved lead field by field against what the sheet's author meant. Files are made
 * in a temporary folder; the file dialog is faked; the data folder is temporary.
 *
 * Set ALD_IMPORT_REPORT to a file path to also write what each wizard step showed (JSON).
 */

let workspace: Workspace;
let running: RunningApp | null = null;
const report: Record<string, unknown> = {};

test.beforeAll(() => {
  workspace = createWorkspace();
});
test.afterAll(async () => {
  await running?.app.close().catch(() => undefined);
  if (process.env['ALD_IMPORT_REPORT']) fs.writeFileSync(process.env['ALD_IMPORT_REPORT'], JSON.stringify(report, null, 2));
  workspace.remove();
});

interface Seen {
  headers: string[];
  sheetOptions: string[];
  warnings: string[];
  columns: { field: string; column: string; why: string; rows: string }[];
  notImported: string;
  problem: string;
  mapMs: number;
  firstView?: unknown;
}

async function openImport(app: RunningApp): Promise<void> {
  await goTo(app.page, 'My Leads');
  await app.page.getByRole('button', { name: 'Import', exact: true }).click();
}

async function scrapeMap(page: Page): Promise<Omit<Seen, 'mapMs'>> {
  return page.evaluate(() => {
    const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const sel = document.querySelector('select[id], select');
    void sel;
    const sheetSelect = [...document.querySelectorAll('select')].find((s) => !s.getAttribute('aria-label'));
    const warnings = [...document.querySelectorAll('ul.bg-amber-50 li')].map((li) => text(li));
    const table = [...document.querySelectorAll('table')].find((t) => text(t.querySelector('caption')) === 'Which column fills each field');
    const columns = table
      ? [...table.querySelectorAll('tbody tr')].map((tr) => {
          const cells = tr.querySelectorAll('td');
          const select = tr.querySelector('select') as HTMLSelectElement | null;
          return {
            field: text(cells[0]),
            column: select ? (select.selectedOptions[0]?.textContent ?? '') : '',
            why: text(cells[2]),
            rows: text(cells[3]),
          };
        })
      : [];
    const preview = [...document.querySelectorAll('table')].find((t) => text(t.querySelector('caption')) === 'File preview');
    const notImported = [...document.querySelectorAll('p')].map(text).find((t) => /will not be imported:/.test(t)) ?? '';
    return {
      headers: preview ? [...preview.querySelectorAll('thead th')].map((th) => text(th)) : [],
      sheetOptions: sheetSelect ? [...sheetSelect.options].map((o) => o.textContent ?? '') : [],
      warnings,
      columns,
      notImported,
      problem: text(document.querySelector('main [role="alert"].text-red-700')),
    };
  });
}

const mainText = (page: Page) => page.locator('main').innerText();

/** Every lead in sheet order, with the fields the sheet can fill. */
async function savedLeads(page: Page): Promise<Required<Expected>[]> {
  return page.evaluate(async () => {
    const api = (window as unknown as { api: Record<string, Record<string, (i: unknown) => Promise<{ ok: boolean; data: never }>>> }).api;
    const list = (await api['leads']!['list']!({
      filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'all' },
      sort: { key: 'sheetOrder', direction: 'asc' },
      page: 1,
      pageSize: 1000,
    })) as unknown as { data: { items: { id: number }[] } };
    const out = [];
    for (const item of list.data.items) {
      const detail = (await api['leads']!['get']!({ id: item.id })) as unknown as {
        data: { lead: Record<string, string>; company: { name: string } | null };
      };
      const { lead, company } = detail.data;
      out.push({
        name: lead['contactName']!,
        company: company?.name ?? '',
        title: lead['designation']!,
        mobile: lead['mobileNumber']!,
        alt: lead['alternativeMobile']!,
        email: lead['email']!,
        linkedin: lead['linkedinUrl']!,
        notes: lead['notes']!,
      });
    }
    return out;
  });
}

const FIELDS = ['name', 'company', 'title', 'mobile', 'alt', 'email', 'linkedin', 'notes'] as const;

function compare(expected: Expected[], saved: Required<Expected>[]): string[] {
  const diffs: string[] = [];
  if (expected.length !== saved.length) diffs.push(`lead count: expected ${expected.length}, saved ${saved.length}`);
  expected.forEach((want, i) => {
    const got = saved.find((s) => s.name === want.name);
    if (!got) {
      diffs.push(`#${i + 1} ${want.name}: not saved (saved: ${saved.map((s) => s.name).join(' | ')})`);
      return;
    }
    if (saved.indexOf(got) !== i) diffs.push(`${want.name}: saved at position ${saved.indexOf(got) + 1}, expected ${i + 1}`);
    for (const field of FIELDS) {
      const w = want[field] ?? '';
      if (got[field] !== w) diffs.push(`${want.name}.${field}: expected ${JSON.stringify(w)}, saved ${JSON.stringify(got[field])}`);
    }
  });
  return diffs;
}

/** 10,000 leads saved in the order of the file, none lost, none changed. */
async function checkBig(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const api = (window as unknown as { api: { leads: { list: (i: unknown) => Promise<{ data: { total: number; items: { contactName: string; mobileNumber: string; email: string; companyName: string }[] } }> } } }).api;
    const list = (n: number) =>
      api.leads.list({
        filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'all' },
        sort: { key: 'sheetOrder', direction: 'asc' },
        page: n,
        pageSize: 1000,
      });
    const diffs: string[] = [];
    let expectedNumber = 1;
    let total = 0;
    for (let n = 1; n <= 10; n++) {
      const { data } = await list(n);
      total = data.total;
      for (const item of data.items) {
        const i = expectedNumber++;
        const want = ['First' + i + ' Last' + i, '+91 9' + String(i).padStart(9, '0'), 'p' + i + '@example.com', 'Company ' + (i % 700)];
        const got = [item.contactName, item.mobileNumber, item.email, item.companyName];
        if (want.join('|') !== got.join('|') && diffs.length < 10) diffs.push('row ' + i + ': expected ' + want.join('|') + ' saved ' + got.join('|'));
      }
    }
    if (total !== 10000) diffs.push('total ' + total);
    if (expectedNumber !== 10001) diffs.push('read ' + (expectedNumber - 1) + ' leads');
    return diffs;
  });
}

async function reset(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const api = (window as unknown as { api: { data: { reset: (i: unknown) => Promise<unknown> } } }).api;
    await api.data.reset({ confirm: 'RESET' });
  });
}

async function runCase(app: RunningApp, c: SheetCase): Promise<{ seen: Seen; check: string; confirm: string; result: string; diffs: string[]; ms: Record<string, number> }> {
  const { page } = app;
  await reset(page);
  const file = await c.build(workspace.filesDir);
  await openImport(app);
  await chooseNext(app, file);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Choose file' }).click();
  await expect(page.getByRole('button', { name: 'Check rows' })).toBeVisible();
  const mapMs = Date.now() - t0;
  const firstView = c.sheet !== undefined ? await scrapeMap(page) : null;
  if (c.mapText) for (const pattern of c.mapText) await expect(page.locator('main')).toContainText(pattern);
  if (c.sheet !== undefined) {
    await page.getByLabel('Sheet to import').selectOption(String(c.sheet));
    await page.waitForTimeout(300);
  }
  const seen = { ...(await scrapeMap(page)), mapMs, firstView };
  const ms: Record<string, number> = { map: mapMs };
  if (seen.problem) return { seen, check: '', confirm: '', result: '', diffs: [], ms };

  let t = Date.now();
  await page.getByRole('button', { name: 'Check rows' }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  ms['check'] = Date.now() - t;
  const check = await mainText(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  const importNow = page.getByRole('button', { name: 'Import now' });
  await expect(importNow).toBeVisible();
  const confirm = await mainText(page);
  t = Date.now();
  await importNow.click();
  await expect(page.getByRole('button', { name: 'Go to leads' })).toBeVisible({ timeout: 120_000 });
  ms['import'] = Date.now() - t;
  const result = await mainText(page);
  if (c.resultText) for (const pattern of c.resultText) expect(result.replace(/\s+/g, ' ')).toMatch(pattern);
  const diffs = c.bigFile ? await checkBig(page) : !c.expected ? [] : compare(c.expected, await savedLeads(page));
  return { seen, check, confirm, result, diffs, ms };
}

for (const c of CASES) {
  test(`${c.id}: ${c.title}`, async () => {
    if (c.knownFailure) test.fail(true, c.knownFailure);
    running ??= await launchApp(workspace);
    const out = await runCase(running, c);
    report[c.id] = { title: c.title, ...out };
    if (process.env['ALD_EXPLORE']) return;
    expect(out.diffs).toEqual([]);
  });
}

for (const c of LIMIT_CASES) {
  test(`${c.id}: ${c.title}`, async () => {
    running ??= await launchApp(workspace);
    const out = await runCase(running, c);
    report[c.id] = { title: c.title, ...out };
    if (process.env['ALD_EXPLORE']) return;
    if (c.refuse) expect(out.seen.problem).toMatch(c.refuse);
    else {
      expect(out.seen.problem).toBe('');
      expect(out.result).toContain('10,000');
    }
  });
}

for (const bad of BAD_FILES) {
  test(`${bad.id}: ${bad.title}`, async () => {
    running ??= await launchApp(workspace);
    const { page } = running;
    await reset(page);
    const file = await bad.build(workspace.filesDir);
    await openImport(running);
    await chooseNext(running, file);
    await page.getByRole('button', { name: 'Choose file' }).click();
    // Either the file is refused on the first page, or the Map step shows a problem.
    const shown = page.locator('main [role="alert"]').first();
    await expect(shown).toBeVisible();
    const message = (await shown.innerText()).trim();
    report[bad.id] = { title: bad.title, message };
    if (process.env['ALD_EXPLORE']) return;
    expect(message).toMatch(bad.message);
    // Nothing can be imported from it: either the page offers no way on, or the button is disabled.
    const next = page.getByRole('button', { name: 'Check rows' });
    if ((await next.count()) > 0) await expect(next).toBeDisabled();
  });
}

test('importing the same file again, and updating a saved lead from a sheet with a second phone', async () => {
  running ??= await launchApp(workspace);
  const { page } = running;
  await reset(page);
  const rows = [
    ['Name', 'Company', 'Mobile', 'Phone 2', 'Email'],
    ['Ila Jain', 'Jain Co', '9700000001', '', 'ila@jain.example'],
    ['Jai Mehra', 'Mehra Co', '9700000002', '', ''],
  ];
  const file = (name: string, data: string[][]) => {
    const p = `${workspace.filesDir}/${name}`;
    fs.writeFileSync(p, data.map((r) => r.join(',')).join('\r\n') + '\r\n');
    return p;
  };
  const run = async (path: string, afterCheck?: () => Promise<void>) => {
    await openImport(running!);
    await chooseNext(running!, path);
    await page.getByRole('button', { name: 'Choose file' }).click();
    await page.getByRole('button', { name: 'Check rows' }).click();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    if (afterCheck) await afterCheck();
    await page.getByRole('button', { name: 'Continue' }).click();
    return page.locator('main').innerText();
  };

  await run(file('first.csv', rows));
  await page.getByRole('button', { name: 'Import now' }).click();
  await expect(page.getByRole('button', { name: 'Go to leads' })).toBeVisible();

  // The same file again: every row is a duplicate and, skipping them, nothing would be imported.
  const again = await run(file('again.csv', rows));
  expect(again).toContain('2 duplicate rows will be skipped');
  await expect(page.getByRole('button', { name: 'Import now' })).toBeDisabled();

  // A sheet that carries a second number for Ila: choosing "Update" fills the blank alternative number only.
  const more = [rows[0]!, ['Ila Jain', 'Jain Co', '9700000001', '9700000099', ''], ['Jai Mehra', 'Mehra Co', '9700000002', '', 'jai@mehra.example']];
  const text = await run(file('more.csv', more), async () => {
    await page.getByLabel('Update the saved lead').check();
  });
  report['update-existing-confirm'] = text;
  await page.getByRole('button', { name: 'Import now' }).click();
  await expect(page.getByRole('button', { name: 'Go to leads' })).toBeVisible();
  const saved = await savedLeads(page);
  report['update-existing-saved'] = saved;
  if (process.env['ALD_EXPLORE']) return;
  expect(saved).toHaveLength(2);
  expect(saved[0]).toMatchObject({ name: 'Ila Jain', mobile: '9700000001', alt: '9700000099', email: 'ila@jain.example' });
  expect(saved[1]).toMatchObject({ name: 'Jai Mehra', mobile: '9700000002', email: 'jai@mehra.example' });
});
