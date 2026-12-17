import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';

/**
 * Deleting and resetting, in the built app with synthetic files and a temporary data
 * folder: delete the leads of one upload, delete selected leads, delete all leads and reset
 * the app, each with its confirmation, counts and automatic backup.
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

function writeSheet(name: string, people: string[]): string {
  const file = path.join(workspace.filesDir, name);
  const rows = people.map((p, i) => `${p},Synthetic Co ${name},+91 90000 0${name.length}${i}00,${p.replace(/\s/g, '.')}@example.com`);
  fs.writeFileSync(file, `Contact name,Company name,Mobile number,Email\r\n${rows.join('\r\n')}\r\n`);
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

const backups = () => {
  const dir = path.join(workspace.dataDir, 'backups');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith('before-')) : [];
};

async function openUploads(page: Page): Promise<void> {
  await goTo(page, 'My Leads');
  await page.getByRole('navigation', { name: /Leads, companies and uploads/ }).getByRole('link', { name: 'Uploads' }).click();
}

test('delete an upload, selected leads, all leads, and reset the app', async () => {
  const first = writeSheet('first.csv', ['Asha One', 'Bela Two', 'Chitra Three']);
  const second = writeSheet('second.csv', ['Dev Four', 'Esha Five']);
  running = await launchApp(workspace);
  const { page } = running;

  await test.step('import two files and log a call on one lead', async () => {
    await importSheet(running!, first);
    await importSheet(running!, second);
    await expect(page.getByRole('link', { name: 'Asha One' })).toBeVisible();
    await page.getByRole('button', { name: 'Log call for Asha One' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log call' });
    await dialog.getByLabel('Outcome').selectOption('DNP');
    await dialog.getByRole('button', { name: 'Save call' }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step('the Uploads list shows both files', async () => {
    await openUploads(page);
    const table = page.getByRole('table', { name: 'Uploads' });
    await expect(table.getByRole('row', { name: /first\.csv/ })).toContainText('3');
    await expect(table.getByRole('row', { name: /second\.csv/ })).toContainText('2');
  });

  await test.step('delete the leads of the first upload after reading the counts', async () => {
    await page.getByRole('button', { name: 'Delete these leads from first.csv' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete the leads from this upload?' });
    await expect(dialog.getByText('3 leads', { exact: true })).toBeVisible();
    await expect(dialog.getByText('1 call', { exact: true })).toBeVisible();
    await expect(dialog.getByText(/saves a backup of all your data/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete these leads' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Leads from first.csv deleted')).toBeVisible();
    const row = page.getByRole('table', { name: 'Uploads' }).getByRole('row', { name: /first\.csv/ });
    await expect(row.getByRole('button', { name: /Delete these leads/ })).toBeDisabled();
    expect(backups()).toHaveLength(1);
  });

  await test.step('delete one selected lead', async () => {
    await goTo(page, 'My Leads');
    await expect(page.getByRole('link', { name: 'Dev Four' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Asha One' })).toHaveCount(0);
    await page.getByLabel('Select Dev Four').check();
    await page.getByRole('button', { name: 'Delete selected' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete the selected leads?' });
    await expect(dialog.getByText('1 lead', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete selected' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('link', { name: 'Dev Four' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Esha Five' })).toBeVisible();
  });

  await test.step('delete all leads only after DELETE is typed', async () => {
    await goTo(page, 'Settings');
    await page.getByRole('button', { name: 'Delete all leads' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete all leads?' });
    await expect(dialog.getByText('1 lead', { exact: true })).toBeVisible();
    const confirm = dialog.getByRole('button', { name: 'Delete all leads' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Type DELETE to confirm').fill('delete');
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('All leads deleted')).toBeVisible();
    await goTo(page, 'My Leads');
    await expect(page.getByText('No leads yet')).toBeVisible();
  });

  await test.step('reset the app only after RESET is typed', async () => {
    await importSheet(running!, writeSheet('third.csv', ['Farid Six']));
    await goTo(page, 'Settings');
    await page.getByRole('button', { name: 'Reset the app' }).click();
    const dialog = page.getByRole('dialog', { name: 'Reset the app?' });
    await expect(dialog.getByText('3 upload records', { exact: true })).toBeVisible();
    await expect(dialog.getByText(/settings, lists .* and message templates are kept/i)).toBeVisible();
    const confirm = dialog.getByRole('button', { name: 'Reset the app' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Type RESET to confirm').fill('RESET');
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('The app was reset')).toBeVisible();

    await goTo(page, 'My Leads');
    await expect(page.getByText('No leads yet')).toBeVisible();
    await openUploads(page);
    await expect(page.getByText('No uploads yet')).toBeVisible();
    await goTo(page, 'Dashboard');
    await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    // Settings are kept: the Settings page still loads with its lists.
    await goTo(page, 'Settings');
    await expect(page.getByRole('heading', { name: 'Data' })).toBeVisible();
    expect(backups().length).toBeGreaterThanOrEqual(4);
  });

  expect(running.errors).toEqual([]);
});
