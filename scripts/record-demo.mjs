// Records the walkthrough in docs/demo/ from the built app, using made-up data only.
// Run: npm run build, then node scripts/record-demo.mjs
/* global document, window -- used inside page.evaluate, which runs in the app's page */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'demo');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ald-demo-'));
const dataDir = path.join(work, 'data');
const videoDir = path.join(work, 'video');
fs.mkdirSync(dataDir);
fs.mkdirSync(out, { recursive: true });

const people = [
  ['Asha Sample', 'Example Industries', 'Operations Head', 'Manufacturing'],
  ['Rohan Demo', 'Sample Logistics', 'Founder', 'Logistics'],
  ['Meera Placeholder', 'Demo Textiles', 'Purchase Manager', 'Textiles'],
  ['Kabir Test', 'Mock Software', 'CTO', 'Software'],
  ['Nisha Fictional', 'Placeholder Foods', 'Director', 'Food'],
  ['Arjun Example', 'Testville Motors', 'Sales Head', 'Automotive'],
  ['Priya Specimen', 'Sample Healthcare', 'Administrator', 'Healthcare'],
  ['Dev Mockson', 'Demo Constructions', 'Project Lead', 'Construction'],
  ['Isha Dummy', 'Example Education', 'Principal', 'Education'],
  ['Vikram Trial', 'Mock Retail', 'Owner', 'Retail'],
];
const csv = path.join(work, 'leads.csv');
fs.writeFileSync(
  csv,
  ['Contact name,Company name,Designation,Industry,Mobile number,Email']
    .concat(
      people.map(
        ([name, company, role, industry], i) =>
          `${name},${company},${role},${industry},+91 90000 000${String(i + 10)},${name.split(' ')[0].toLowerCase()}@example.com`,
      ),
    )
    .join('\r\n'),
);

const env = { ...process.env, AI_LEAD_DESK_DATA_DIR: dataDir };
delete env.ELECTRON_RUN_AS_NODE;
const size = { width: 1280, height: 800 };
const app = await _electron.launch({
  args: [path.join(root, 'tests', 'e2e', 'bootstrap.cjs')],
  env,
  recordVideo: { dir: videoDir, size },
});
const page = await app.firstWindow();
page.setDefaultTimeout(15_000);
await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(s.width, s.height), size);

const pause = (ms = 2500) => page.waitForTimeout(ms);
const go = async (section) => {
  await page.getByRole('navigation').getByRole('link', { name: section, exact: true }).first().click();
  await pause(900);
};
/** Shows a caption along the bottom of the window. */
async function caption(text) {
  await page.evaluate((value) => {
    let box = document.getElementById('demo-caption');
    if (!box) {
      box = document.createElement('div');
      box.id = 'demo-caption';
      Object.assign(box.style, {
        position: 'fixed', left: '50%', bottom: '18px', transform: 'translateX(-50%)', zIndex: '2147483647',
        background: '#0f172a', color: '#ffffff', padding: '12px 22px', borderRadius: '10px', fontSize: '17px',
        fontWeight: '600', maxWidth: '80%', textAlign: 'center', pointerEvents: 'none',
        boxShadow: '0 8px 24px rgba(0,0,0,.35)',
      });
    }
    box.textContent = value;
    // An open dialog sits above the page, so the caption goes inside it.
    (document.querySelector('dialog[open]') ?? document.body).appendChild(box);
  }, text);
}
async function shot(name, text) {
  await caption(text);
  await pause(3200);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
}
/** Calls the app's own API and fails loudly if it refuses. */
async function api(group, method, input) {
  const result = await page.evaluate(([g, m, i]) => window.api[g][m](i), [group, method, input]);
  if (!result.ok) throw new Error(`${group}.${method}: ${JSON.stringify(result.error)}`);
  return result.data;
}
const hoursFromNow = (h) => new Date(Date.now() + h * 3_600_000).toISOString();

try {
  await page.getByRole('link', { name: 'Dashboard' }).waitFor();
  await caption('AI Lead Desk: your cold-calling workspace. Everything stays on your computer.');
  await pause(3500);

  await go('My Leads');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await app.evaluate((_e, file) => { globalThis.e2e.path = file; }, csv);
  await caption('1. Import your assigned leads from Excel or CSV');
  await pause();
  await page.getByRole('button', { name: 'Choose file' }).click();
  await shot('01-import', 'Match your spreadsheet columns to the CRM fields');
  await page.getByRole('button', { name: 'Check rows' }).click();
  await caption('Every row is checked, including for duplicates');
  await pause();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Import now' }).click();
  await pause(1500);
  await page.getByRole('button', { name: 'Go to leads' }).click();
  await shot('02-leads', '2. All your leads in one list, with search and filters');

  // Background activity so the screens have something to show.
  const calls = [
    [2, 'DNP', 'No answer'], [3, 'Connected', 'Asked for a company profile'], [4, 'Interested', 'Wants a demo next week'],
    [5, 'Busy', ''], [6, 'Not Interested', 'Already has a vendor'], [7, 'Connected', 'Call again after budget review'],
    [8, 'DNP', ''], [3, 'Interested', 'Liked the profile'], [2, 'Connected', 'Reached on second try'],
  ];
  let minutes = calls.length * 7;
  for (const [leadId, outcome, notes] of calls) {
    await api('calls', 'create', {
      leadId, at: new Date(Date.now() - (minutes -= 6) * 60_000).toISOString(), outcome, notes,
      prospectResponse: '', interestLevel: outcome === 'Interested' ? 'High' : '', nextAction: '', followupRequired: false,
    });
  }
  await api('leads', 'setStatus', { ids: [3, 4], status: 'Interested' });
  await api('leads', 'setStatus', { ids: [2, 7], status: 'Contacted' });
  await api('leads', 'setStatus', { ids: [6], status: 'Not Interested' });
  await api('leads', 'setStatus', { ids: [9], status: 'Converted' });
  await api('followups', 'create', {
    leadId: 3, type: 'Email', title: 'Send company profile', description: '', scheduledAt: hoursFromNow(2), priority: 'High', remind: true,
  });
  await api('followups', 'create', {
    leadId: 7, type: 'Call', title: 'Call after budget review', description: '', scheduledAt: hoursFromNow(24 * 30), priority: 'Medium', remind: true,
  });
  await api('meetings', 'create', {
    leadId: 4, title: 'Product demo', at: hoursFromNow(48), platform: 'Google Meet', link: '', purpose: 'Show the product', notes: '', status: 'Scheduled', reminder: '30',
  });
  await api('activities', 'create', {
    leadId: 4, type: 'LinkedIn', at: new Date().toISOString(), summary: 'Sent connection request', details: '',
  });
  await api('templates', 'create', {
    kind: 'email', name: 'Post-call follow-up', category: 'Post-call follow-up', subject: 'Great speaking with you, {{contact_name}}',
    body: 'Hi {{contact_name}},\n\nThank you for your time today. As promised, here are a few details on how we can help {{company_name}}.\n\nRegards',
  });

  await go('My Leads');
  await page.getByRole('table').getByRole('link', { name: 'Asha Sample' }).click();
  await caption('3. Each lead has its own profile and full history');
  await pause();
  await page.getByRole('button', { name: 'Log call' }).first().click();
  const call = page.getByRole('dialog', { name: 'Log call' });
  await call.getByLabel('Outcome').selectOption('Interested');
  await call.getByLabel('Next action').fill('Share the quotation');
  await call.getByLabel('Follow-up needed').check();
  await shot('03-log-call', '4. After a call, record the outcome (including DNP) and what happens next');
  await call.getByRole('button', { name: 'Save call' }).click();
  await page.getByRole('button', { name: 'Add follow-up' }).last().click();
  const followup = page.getByRole('dialog', { name: 'Schedule the follow-up' });
  await followup.waitFor();
  await followup.getByRole('button', { name: 'In 1 week' }).click();
  await shot('04-schedule-follow-up', '5. Schedule the follow-up: in an hour, next week, in two months, or any date');
  await followup.getByRole('button', { name: 'Schedule follow-up' }).click();
  await followup.waitFor({ state: 'hidden' });
  await shot('05-lead-profile', 'The call and follow-up are saved to the lead’s timeline');

  await go('Follow-ups');
  await page.getByRole('tab', { name: /All/ }).first().click();
  await shot('06-follow-ups', '6. See what is due today, tomorrow, later or overdue');
  await go('Reminders');
  await page.getByRole('tab', { name: /Upcoming/ }).click();
  await shot('07-reminders', '7. Reminders alert you while the app is open; missed ones appear when you reopen it');
  await go('Meetings');
  await shot('08-meetings', '8. Track meetings, with a reminder before each one');

  await go('Templates');
  await page.getByRole('button', { name: 'Preview and copy' }).first().click();
  const preview = page.getByRole('dialog', { name: 'Post-call follow-up' });
  await preview.getByLabel('Lead').fill('Asha');
  await preview.getByRole('button', { name: /Asha Sample/ }).click();
  await shot('09-templates', '9. Email and WhatsApp templates fill in the lead’s details, ready to copy');
  await preview.getByRole('button', { name: 'Close' }).last().click();
  await page.evaluate(() => document.getElementById('demo-caption')?.remove());

  await go('Dashboard');
  await shot('10-dashboard', '10. The dashboard shows your day at a glance');
  await go('Reports');
  await shot('11-reports', '11. Reports for today, this week, this month or any dates');
  await page.getByRole('link', { name: 'End of day' }).click();
  await pause(900);
  await shot('12-end-of-day', '12. Your end-of-day report is written for you: edit, copy or export it');
  await go('Settings');
  // Scroll only as far as the backup card: the panel below it shows this machine's paths.
  await page.getByRole('button', { name: 'Back up now' }).evaluate((button) => {
    button.style.scrollMarginBottom = '120px';
    button.scrollIntoView({ block: 'end' });
  });
  await shot('13-backup', '13. Back up your data, and restore it if anything goes wrong');
  await go('Dashboard');
  await caption('That’s AI Lead Desk. No subscription, no cloud, no AI fees.');
  await pause(3500);
} catch (error) {
  await page.screenshot({ path: path.join(work, 'failure.png') });
  console.error(`Failed. Screen saved to ${path.join(work, 'failure.png')}`);
  await app.close();
  throw error;
}

const video = page.video();
await app.close();
fs.copyFileSync(await video.path(), path.join(out, 'walkthrough.webm'));
fs.rmSync(work, { recursive: true, force: true });
console.log('Saved the walkthrough to docs/demo/');
