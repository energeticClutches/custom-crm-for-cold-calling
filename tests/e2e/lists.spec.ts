import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';

/**
 * The Leads list in the built app, with synthetic files and a temporary data folder: page
 * sizes, the order of the imported file, blank cells, and 1000 rows on one page (selecting,
 * changing the status of and deleting rows, with the time each step takes).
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

/** Names that are not in alphabetical order, so a name sort and the file order differ. */
const nameOfRow = (i: number) => `Person ${String((i * 37) % 1000).padStart(4, '0')} Row${i}`;

/** Every 3rd row has no phone, every 4th no email, every 5th no designation: the cells must stay blank. */
function writeSheet(name: string, count: number, prefix: string): string {
  const lines = ['Contact name,Company name,Mobile number,Email,Designation'];
  for (let i = 1; i <= count; i++) {
    const phone = i % 3 === 0 ? '' : `+91 9${prefix.charCodeAt(0) % 10}${String(i).padStart(8, '0')}`;
    const email = i % 4 === 0 ? '' : `p${i}.${prefix}@example.com`;
    const designation = i % 5 === 0 ? '' : 'Purchase Head';
    lines.push(`${nameOfRow(i)} ${prefix},Synthetic Co ${prefix}${i},${phone},${email},${designation}`);
  }
  const file = path.join(workspace.filesDir, name);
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

const rows = (page: Page) => page.getByRole('table', { name: 'Leads' }).locator('tbody tr');
const firstNames = (page: Page, count: number) =>
  rows(page).locator('td:nth-child(2) a').evaluateAll((links, n) => links.slice(0, n).map((a) => a.textContent), count);

/**
 * Times a step inside the page, so the figure has no test-tool delay in it: from the moment the
 * step starts until the browser has painted twice. `step` runs in the page.
 */
const PAINT = `
  const twoFrames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const tableRows = () => document.querySelectorAll('table tbody tr').length;
  const waitForRows = (n) => new Promise((done) => {
    if (tableRows() === n) return done();
    const watch = new MutationObserver(() => { if (tableRows() === n) { watch.disconnect(); done(); } });
    watch.observe(document.body, { childList: true, subtree: true });
  });
`;
async function timeInPage(page: Page, body: string): Promise<{ total: number; script: number }> {
  return page.evaluate(
    `(async () => { ${PAINT} const t0 = performance.now(); ${body}; const script = performance.now() - t0; await twoFrames(); return { total: performance.now() - t0, script }; })()`,
  ) as Promise<{ total: number; script: number }>;
}

test('the list follows the file, offers 100 to 1000 per page, and shows blanks as blanks', async () => {
  running = await launchApp(workspace);
  const { page } = running;
  await importSheet(running, writeSheet('first.csv', 150, 'A'));

  await test.step('page 1 has the first 100 rows of the file, page 2 the other 50', async () => {
    await expect(rows(page)).toHaveCount(100);
    expect(await firstNames(page, 100)).toEqual(Array.from({ length: 100 }, (_, i) => `${nameOfRow(i + 1)} A`));
    await expect(page.getByText('sheet order (first row of the file first)')).toBeVisible();
    await expect(page.getByText('Showing 1-100 of 150')).toBeVisible();
    const sizes = await page.getByLabel('Rows per page').locator('option').allTextContents();
    expect(sizes).toEqual(['100', '250', '500', '1000']);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(rows(page)).toHaveCount(50);
    expect(await firstNames(page, 50)).toEqual(Array.from({ length: 50 }, (_, i) => `${nameOfRow(i + 101)} A`));
  });

  await test.step('a later upload comes after the first one', async () => {
    await importSheet(running!, writeSheet('second.csv', 20, 'B'));
    await expect(rows(page)).toHaveCount(100);
    await page.getByLabel('Rows per page').selectOption('250');
    await expect(rows(page)).toHaveCount(170);
    const names = await firstNames(page, 170);
    expect(names.slice(0, 150)).toEqual(Array.from({ length: 150 }, (_, i) => `${nameOfRow(i + 1)} A`));
    expect(names.slice(150)).toEqual(Array.from({ length: 20 }, (_, i) => `${nameOfRow(i + 1)} B`));
  });

  await test.step('a lead added by hand comes last', async () => {
    await page.getByRole('button', { name: 'Add lead' }).click();
    await page.getByLabel('Contact name').fill('Aaron Added By Hand');
    await page.getByRole('button', { name: 'Add lead', exact: true }).click();
    await goTo(page, 'My Leads');
    await page.getByLabel('Rows per page').selectOption('250');
    await expect(rows(page)).toHaveCount(171);
    expect((await firstNames(page, 171))[170]).toBe('Aaron Added By Hand');
  });

  await test.step('blank values are blank cells, not a dash or a word', async () => {
    // Row 15 of the first file has no phone (3), no email (not used in the table) and no designation (5).
    const cells = await rows(page).nth(14).locator('td').allInnerTexts();
    expect(cells[2]).toBe('Synthetic Co A15');
    expect(cells[3]).toBe('');
    expect(cells[4]).toBe('');
    const all = (await rows(page).locator('td').allInnerTexts()).join('|');
    expect(all).not.toMatch(/Not set|N\/A|—|–/);
    // A lead added by hand with nothing but a name has blank company, designation and phone.
    const hand = await rows(page).nth(170).locator('td').allInnerTexts();
    expect(hand.slice(2, 6)).toEqual(['', '', '', '']);
  });

  await test.step('sorting by a column works, and "Back to sheet order" returns to the file order', async () => {
    await page.getByRole('table', { name: 'Leads' }).getByRole('button', { name: 'Name', exact: true }).click();
    await expect(page.getByText('Name, ascending')).toBeVisible();
    await expect.poll(async () => (await firstNames(page, 1))[0]).not.toBe(`${nameOfRow(1)} A`);
    const sorted = await firstNames(page, 5);
    expect(sorted).toEqual([...sorted].sort((a, b) => (a ?? '').localeCompare(b ?? '')));
    expect(sorted[0]).not.toBe(`${nameOfRow(1)} A`);

    await page.getByRole('button', { name: 'Back to sheet order' }).click();
    await expect(page.getByText('sheet order (first row of the file first)')).toBeVisible();
    await expect.poll(async () => (await firstNames(page, 1))[0]).toBe(`${nameOfRow(1)} A`);

    await page.getByRole('button', { name: 'Show last row first' }).click();
    await expect(page.getByText('sheet order (last row first)')).toBeVisible();
    await expect.poll(async () => (await firstNames(page, 1))[0]).toBe('Aaron Added By Hand');
    await page.getByRole('button', { name: 'Show first row first' }).click();
    await expect.poll(async () => (await firstNames(page, 1))[0]).toBe(`${nameOfRow(1)} A`);
  });

  await test.step('a saved page size that is no longer offered (25, 50) falls back to 100', async () => {
    for (const size of [25, 50, 1001]) {
      await page.evaluate((s) => {
        window.location.hash = `#/leads?size=${s}`;
      }, size);
      await expect(page.getByLabel('Rows per page')).toHaveValue('100');
      await expect(rows(page)).toHaveCount(100);
    }
    await page.evaluate(() => {
      window.location.hash = '#/leads?size=500';
    });
    await expect(page.getByLabel('Rows per page')).toHaveValue('500');
  });

  expect(running.errors).toEqual([]);
});

test('1000 rows on one page: quick to show, select, change status and delete', async () => {
  const fresh = createWorkspace();
  const second = await launchApp(fresh);
  const { page } = second;
  try {
    const file = path.join(fresh.filesDir, 'big.csv');
    const lines = ['Contact name,Company name,Mobile number,Email,Designation'];
    for (let i = 1; i <= 1000; i++) {
      lines.push(`${nameOfRow(i)},Synthetic Co ${i},+91 9${String(i).padStart(9, '0')},p${i}@example.com,${i % 5 ? 'Purchase Head' : ''}`);
    }
    fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`);
    await importSheet(second, file);
    await expect(rows(page)).toHaveCount(100);

    // The list call alone (what the main process answers), then the page painted with 1000 rows.
    const listMs = await page.evaluate(async () => {
      const api = (window as unknown as { api: { leads: { list(q: unknown): Promise<unknown> } } }).api;
      const query = {
        filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active' },
        sort: { key: 'sheetOrder', direction: 'asc' },
        page: 1,
        pageSize: 1000,
      };
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        await api.leads.list(query);
        times.push(performance.now() - t0);
      }
      return times;
    });
    const showMs = await timeInPage(
      page,
      `const select = document.querySelector('nav[aria-label="Pagination"] select');
       Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, '1000');
       select.dispatchEvent(new Event('change', { bubbles: true }));
       await waitForRows(1000)`,
    );
    await expect(rows(page)).toHaveCount(1000);
    const selectAllMs = await timeInPage(page, `document.querySelector('thead input[type=checkbox]').click()`);
    await expect(page.getByRole('region', { name: 'Selected leads' })).toContainText(/1,?000 leads selected/);
    const clearMs = await timeInPage(page, `document.querySelector('thead input[type=checkbox]').click()`);
    await expect(page.getByRole('region', { name: 'Selected leads' })).toBeHidden();
    const toggleMs = await timeInPage(page, `document.querySelectorAll('tbody input[type=checkbox]')[499].click()`);
    await expect(page.getByText('1 lead selected')).toBeVisible();
    console.warn(
      `1000 leads in the built app: list call ${listMs.map((m) => m.toFixed(0)).join('/')} ms (5 runs); ` +
        `list call, 1000 rows rendered and painted ${showMs.total.toFixed(0)} ms (script ${showMs.script.toFixed(0)}); select all 1000 ${selectAllMs.total.toFixed(0)} ms (script ${selectAllMs.script.toFixed(0)}); ` +
        `unselect all ${clearMs.total.toFixed(0)} ms (script ${clearMs.script.toFixed(0)}); tick one row ${toggleMs.total.toFixed(0)} ms (script ${toggleMs.script.toFixed(0)})`,
    );
    expect(Math.min(...listMs)).toBeLessThan(1000);
    expect(showMs.total).toBeLessThan(3000);

    await test.step('select all on this page selects the 1000 visible rows; change their status', async () => {
      await page.getByRole('button', { name: 'Clear selection' }).click();
      await page.getByLabel('Select all rows on this page').check();
      await expect(page.getByRole('region', { name: 'Selected leads' })).toContainText(/1,?000 leads selected/);
      await page.getByLabel('Change status to').selectOption('Contacted');
      await page.getByRole('button', { name: 'Update status' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Update' }).click();
      await expect(page.getByText(/1,?000 leads updated/)).toBeVisible();
      await expect(rows(page).first()).toContainText('Contacted');
      await expect(rows(page).last()).toContainText('Contacted');
    });

    await test.step('500 rows on a page: select all, then delete them', async () => {
      await page.getByLabel('Rows per page').selectOption('500');
      await expect(rows(page)).toHaveCount(500);
      await page.getByLabel('Select all rows on this page').check();
      await expect(page.getByRole('region', { name: 'Selected leads' })).toContainText('500 leads selected');
      await page.getByRole('button', { name: 'Delete selected' }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete the selected leads?' });
      await expect(dialog.getByText('500 leads', { exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'Delete selected' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('500 leads deleted')).toBeVisible();
      await expect(page.getByText('Showing 1-500 of 500')).toBeVisible();
      // The 500 that are left are the second half of the file, still in file order.
      expect((await firstNames(page, 1))[0]).toBe(`${nameOfRow(501)}`);
    });

    expect(second.errors).toEqual([]);
  } finally {
    await second.app.close().catch(() => undefined);
    fresh.remove();
  }
});
