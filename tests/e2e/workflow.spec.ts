import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { format } from 'date-fns';
import { chooseNext, createWorkspace, goTo, launchApp, type RunningApp, type Workspace } from './app';

/**
 * The full workflow from the specification (section 17), in the built app with synthetic
 * data: import a lead, log a DNP and a connected call, schedule a follow-up with a
 * reminder, close the app, reopen it after the reminder fell due, see it as missed,
 * complete it and produce the end-of-day report. Then back up and restore.
 */

const LEAD = 'Asha Testperson';
const FOLLOWUP = 'Send the quotation';

let workspace: Workspace;
let running: RunningApp | null = null;

test.beforeAll(() => {
  workspace = createWorkspace();
});
test.afterAll(async () => {
  await running?.app.close().catch(() => undefined);
  workspace.remove();
});

test('import, call, follow up, miss the reminder, complete it, report, back up and restore', async () => {
  const csv = path.join(workspace.filesDir, 'leads.csv');
  fs.writeFileSync(csv, `Contact name,Company name,Mobile number,Email\r\n${LEAD},Example Industries,+91 90000 00001,asha@example.com\r\n`);

  running = await launchApp(workspace);
  let { page } = running;

  await test.step('turn off Windows notifications and choose a default snooze in Settings', async () => {
    await goTo(page, 'Settings');
    // The box changes once the setting has been saved.
    await page.getByLabel('Show Windows notifications for reminders').click();
    await expect(page.getByLabel('Show Windows notifications for reminders')).not.toBeChecked();
    await expect(page.getByLabel('Play a sound with them')).toBeDisabled();
    await page.getByLabel('Default snooze').selectOption('30');
  });

  await test.step('import the lead', async () => {
    await goTo(page, 'My Leads');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await chooseNext(running!, csv);
    await page.getByRole('button', { name: 'Choose file' }).click();
    await page.getByRole('button', { name: 'Check rows' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Import now' }).click();
    await page.getByRole('button', { name: 'Go to leads' }).click();
    await page.getByRole('link', { name: LEAD }).click();
    await expect(page.getByRole('heading', { name: LEAD })).toBeVisible();
  });

  await test.step('log a DNP call', async () => {
    await page.getByRole('button', { name: 'Log call' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Log call' });
    await dialog.getByLabel('Outcome').selectOption('DNP');
    await dialog.getByRole('button', { name: 'Save call' }).click();
    await expect(dialog).toBeHidden();
  });

  // The reminder is set one to two minutes ahead, so it can fall due while the app is closed.
  const due = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 120_000);

  await test.step('log a connected call and schedule the follow-up with its reminder', async () => {
    await page.getByRole('button', { name: 'Log call' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Log call' });
    await dialog.getByLabel('Outcome').selectOption('Connected');
    await dialog.getByLabel('Next action').fill(FOLLOWUP);
    await dialog.getByLabel('Follow-up needed').check();
    await dialog.getByRole('button', { name: 'Save call' }).click();
    await page.getByRole('button', { name: 'Add follow-up' }).last().click();
    const followup = page.getByRole('dialog', { name: 'Schedule the follow-up' });
    await expect(followup.getByLabel('Title')).toHaveValue(FOLLOWUP);
    await followup.locator('input[type="datetime-local"]').fill(format(due, "yyyy-MM-dd'T'HH:mm"));
    await expect(followup.getByLabel('Remind me at this time')).toBeChecked();
    await followup.getByRole('button', { name: 'Schedule follow-up' }).click();
    await expect(followup).toBeHidden();
    await goTo(page, 'Reminders');
    await page.getByRole('tab', { name: /Upcoming/ }).click();
    await expect(page.getByRole('tabpanel', { name: 'Upcoming' }).getByText(FOLLOWUP)).toBeVisible();
  });

  await test.step('close the app and reopen it after the reminder fell due', async () => {
    expect(running!.errors).toEqual([]);
    await running!.app.close();
    running = null;
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, due.getTime() - Date.now()) + 3000));
    running = await launchApp(workspace);
    page = running.page;
  });

  await test.step('see the missed reminder and complete it', async () => {
    await expect(page.getByText('1 reminder missed while the app was closed')).toBeVisible();
    await page.getByRole('button', { name: 'View missed' }).click();
    const main = page.getByRole('tabpanel', { name: 'Missed' });
    await expect(main.getByText(FOLLOWUP)).toBeVisible();

    // The default chosen in Settings is the focused snooze choice.
    await main.getByRole('button', { name: 'Snooze' }).click();
    const snooze = page.getByRole('dialog', { name: 'Snooze reminder' });
    await expect(snooze.getByRole('button', { name: '30 minutes' })).toBeFocused();
    await snooze.getByRole('button', { name: 'Close' }).click();

    await main.getByRole('button', { name: 'Mark completed' }).click();
    await expect(main.getByText(FOLLOWUP)).toBeHidden();
    await page.getByRole('tab', { name: /Completed/ }).click();
    await expect(page.getByRole('tabpanel', { name: 'Completed' }).getByText(FOLLOWUP)).toBeVisible();
  });

  await test.step('produce the end-of-day report', async () => {
    await goTo(page, 'Reports');
    await page.getByRole('link', { name: 'End of day' }).click();
    const summary = page.getByLabel('Summary text');
    await expect(summary).toHaveValue(/Calls: 2 made, 1 successful connection, 1 DNP/);
    await expect(summary).toHaveValue(/Follow-ups: 1 completed/);
    await page.getByRole('button', { name: 'Save summary' }).click();
    await expect(page.getByText(/^Saved /)).toBeVisible();
  });

  await test.step('unsaved report text for an earlier day is not thrown away without asking', async () => {
    await page.getByRole('button', { name: 'Yesterday' }).click();
    await expect(page.getByLabel('Summary text')).toHaveValue('No activity was recorded on this day.');
    await page.getByLabel('Summary text').fill('Typed but not saved');
    await page.getByRole('link', { name: 'End of day' }).click();
    const ask = page.getByRole('dialog', { name: 'Discard what you have entered?' });
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.getByLabel('Summary text')).toHaveValue('Typed but not saved');
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await ask.getByRole('button', { name: 'Discard and leave' }).click();
    await expect(page.getByLabel('Summary text')).toHaveValue(/Calls: 2 made/);
  });

  await test.step('changing the lead in a template preview asks before discarding typed values', async () => {
    await goTo(page, 'Templates');
    await page.getByRole('button', { name: /New .*template/i }).first().click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Name').fill('Introduction');
    await form.getByLabel('Category').selectOption('Introduction');
    await form.getByLabel('Subject').fill('Hello {{contact_name}}');
    await form.getByLabel('Message').fill('Price {{price}} {{constructor}}');
    await form.getByRole('button', { name: 'Save template' }).click();
    await page.getByRole('button', { name: 'Preview and copy' }).click();
    const preview = page.getByRole('dialog', { name: 'Introduction' });
    await preview.getByLabel('Lead').fill('Asha');
    await preview.getByRole('button', { name: new RegExp(LEAD) }).click();
    await preview.getByLabel('{{price}}').fill('500');
    await preview.getByRole('button', { name: 'Change lead' }).click();
    await preview.getByRole('button', { name: 'Keep editing' }).click();
    await expect(preview.getByLabel('{{price}}')).toHaveValue('500');
    await preview.getByRole('button', { name: 'Copy message' }).click();
    const copied = await running!.app.evaluate(() => (globalThis as unknown as { e2e: { clipboard: string } }).e2e.clipboard);
    expect(copied).toBe('Price 500 {{constructor}}');
    await preview.getByRole('button', { name: 'Close' }).last().click();
  });

  const backupFolder = path.join(workspace.filesDir, 'backups');
  fs.mkdirSync(backupFolder);

  await test.step('add a custom value and back up', async () => {
    await goTo(page, 'Settings');
    await expect(page.getByRole('button', { name: 'Rename New', exact: true })).toHaveCount(0);
    await page.getByLabel('Add to lead statuses').fill('Warm');
    await page.getByLabel('Add to lead statuses').press('Enter');
    await expect(page.getByRole('button', { name: 'Rename Warm' })).toBeVisible();
    await chooseNext(running!, backupFolder);
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByText(/Backup saved and checked/)).toBeVisible();
    expect(fs.readdirSync(backupFolder)).toHaveLength(1);
  });

  await test.step('change something, then restore the backup', async () => {
    await page.getByLabel('Add to lead sources').fill('Added after backup');
    await page.getByLabel('Add to lead sources').press('Enter');
    await expect(page.getByRole('button', { name: 'Rename Added after backup' })).toBeVisible();

    await chooseNext(running!, path.join(backupFolder, fs.readdirSync(backupFolder)[0]!));
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    const confirm = page.getByRole('dialog', { name: 'Replace your data with this backup?' });
    await expect(confirm).toContainText('1 lead, 2 calls, 1 follow-up');
    await confirm.getByRole('button', { name: 'Restore backup' }).click();
    await page.getByRole('dialog', { name: 'Backup restored' }).getByRole('button', { name: 'Continue' }).click();

    await goTo(page, 'Settings');
    await expect(page.getByRole('button', { name: 'Rename Warm' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rename Added after backup' })).toHaveCount(0);
    expect(fs.readdirSync(path.join(workspace.dataDir, 'backups')).some((f) => f.startsWith('pre-restore-'))).toBe(true);
  });

  await test.step('a file that is not a backup is refused with a plain message', async () => {
    await chooseNext(running!, csv);
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'not a usable AI Lead Desk backup' })).toBeVisible();
  });

  await test.step('the restored data is still there after another restart', async () => {
    expect(running!.errors).toEqual([]);
    await running!.app.close();
    running = await launchApp(workspace);
    page = running.page;
    await goTo(page, 'My Leads');
    await expect(page.getByRole('table').getByRole('link', { name: LEAD })).toBeVisible();
    await goTo(page, 'Calls');
    await expect(page.getByRole('table').getByText('DNP')).toBeVisible();
    expect(running.errors).toEqual([]);
  });
});
