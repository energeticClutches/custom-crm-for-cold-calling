import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../database';
import { initializeDatabase } from '../../database';
import { openDatabase } from '../../database/db';
import { getSchemaVersion, runMigrations } from '../../database/migrate';
import { MIGRATIONS } from '../../database/migrations';
import { getAllSettings, setSetting } from '../../database/repositories/settings.repository';
import { listCalls } from '../../electron/services/calls.service';
import {
  deleteAllLeads,
  deleteLeads,
  deleteUploadLeads,
  previewDeleteAllLeads,
  previewDeleteLeads,
  previewDeleteUpload,
  previewReset,
  resetApp,
  type DeletionOptions,
} from '../../electron/services/deletion.service';
import { getEodReport } from '../../electron/services/eod.service';
import { createFollowup, listFollowups } from '../../electron/services/followups.service';
import { listImportBatches } from '../../electron/services/import/batches';
import { listLeads } from '../../electron/services/leads.service';
import { listMeetings } from '../../electron/services/meetings.service';
import { createReminderEngine, type ReminderNotifier } from '../../electron/services/reminder-engine';
import { getReminderSummary, listReminders } from '../../electron/services/reminders.service';
import { getDashboard, getPeriodReport, listInteractions } from '../../electron/services/reports.service';
import { createTemplate } from '../../electron/services/templates.service';
import { ALL_IPC_CHANNELS, IPC_CHANNELS } from '../../shared/constants/ipc';
import { MAX_BULK_IDS } from '../../shared/constants/lead';
import { ipcInputSchemas } from '../../shared/schemas/ipc';
import { createTestDatabase, makeTempDir, TEST_NOW, type TestDatabase } from '../helpers/test-db';

/**
 * Deleting leads, deleting an upload, deleting all leads and resetting the app, on
 * synthetic data. The database lives in a temporary folder.
 */

let t: TestDatabase;
let db: Db;
let options: DeletionOptions;
const NOW = new Date('2026-12-17T10:00:00.000Z');
const FUTURE = '2027-01-15T10:00:00.000Z';

beforeEach(() => {
  t = createTestDatabase();
  db = t.db;
  options = { backupDir: path.join(t.dir, 'backups'), now: () => NOW };
});
afterEach(() => t.cleanup());

const count = (table: string, where = '1 = 1'): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
const flag = (): number =>
  (db.prepare('SELECT deleting FROM maintenance_flag WHERE id = 1').get() as { deleting: number }).deleting;

function addBatch(name: string): number {
  return Number(
    db
      .prepare('INSERT INTO import_batches (file_name, imported_at, rows_read, leads_created) VALUES (?, ?, 3, 3)')
      .run(name, TEST_NOW).lastInsertRowid,
  );
}

interface Seed {
  batchId?: number | null;
  calls?: number;
  followups?: number;
  meetings?: number;
  activities?: number;
}

/** One lead with the given amount of history, each follow-up and meeting with its own reminder. */
function addLead(name: string, seed: Seed = {}): number {
  const company = Number(
    db
      .prepare('INSERT INTO companies (company_name, created_at, updated_at) VALUES (?, ?, ?)')
      .run(`${name} Co`, TEST_NOW, TEST_NOW).lastInsertRowid,
  );
  const leadId = Number(
    db
      .prepare(
        'INSERT INTO leads (contact_name, company_id, import_batch_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(name, company, seed.batchId ?? null, TEST_NOW, TEST_NOW).lastInsertRowid,
  );
  for (let i = 0; i < (seed.calls ?? 0); i++) {
    db.prepare(
      'INSERT INTO call_logs (lead_id, call_datetime, call_outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).run(leadId, TEST_NOW, 'DNP', TEST_NOW, TEST_NOW);
  }
  for (let i = 0; i < (seed.followups ?? 0); i++) {
    const followupId = Number(
      db
        .prepare(
          `INSERT INTO followups (lead_id, followup_type, title, scheduled_at, created_at, updated_at)
           VALUES (?, 'Call', 'Call back', ?, ?, ?)`,
        )
        .run(leadId, FUTURE, TEST_NOW, TEST_NOW).lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO reminders (lead_id, followup_id, title, reminder_type, scheduled_at, created_at, updated_at)
       VALUES (?, ?, 'Call back', 'Call', ?, ?, ?)`,
    ).run(leadId, followupId, FUTURE, TEST_NOW, TEST_NOW);
  }
  for (let i = 0; i < (seed.meetings ?? 0); i++) {
    const meetingId = Number(
      db
        .prepare(
          `INSERT INTO meetings (lead_id, meeting_title, meeting_datetime, created_at, updated_at)
           VALUES (?, 'Demo', ?, ?, ?)`,
        )
        .run(leadId, FUTURE, TEST_NOW, TEST_NOW).lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO reminders (lead_id, meeting_id, title, reminder_type, scheduled_at, created_at, updated_at)
       VALUES (?, ?, 'Demo', 'Meeting', ?, ?, ?)`,
    ).run(leadId, meetingId, FUTURE, TEST_NOW, TEST_NOW);
  }
  for (let i = 0; i < (seed.activities ?? 0); i++) {
    db.prepare(
      `INSERT INTO activities (lead_id, activity_type, activity_title, activity_datetime, created_at)
       VALUES (?, 'Note', 'Noted', ?, ?)`,
    ).run(leadId, TEST_NOW, TEST_NOW);
  }
  return leadId;
}

/** A reminder that belongs to no lead at all. */
function addStandaloneReminder(): void {
  db.prepare(
    "INSERT INTO reminders (title, reminder_type, scheduled_at, created_at, updated_at) VALUES ('Tidy up', 'Task', ?, ?, ?)",
  ).run(FUTURE, TEST_NOW, TEST_NOW);
}

/** Four leads: A and B from one upload (A with history), C from another, D added by hand. */
function standardSet() {
  const first = addBatch('first.xlsx');
  const second = addBatch('second.csv');
  const a = addLead('Asha', { batchId: first, calls: 2, followups: 1, meetings: 1, activities: 3 });
  const b = addLead('Bela', { batchId: first, calls: 1 });
  const c = addLead('Chitra', { batchId: second, calls: 4, followups: 2, activities: 1 });
  const d = addLead('Dev', { calls: 1, meetings: 1 });
  return { first, second, a, b, c, d };
}

describe('migration 006', () => {
  it('applies on a version 5 database and keeps its data and its protection', () => {
    const dir = makeTempDir();
    const file = path.join(dir, 'v5.db');
    const old = openDatabase(file);
    runMigrations(old, { migrations: MIGRATIONS.slice(0, 5) });
    expect(getSchemaVersion(old)).toBe(5);
    old
      .prepare("INSERT INTO leads (contact_name, created_at, updated_at) VALUES ('Old Lead', ?, ?)")
      .run(TEST_NOW, TEST_NOW);
    old
      .prepare(
        "INSERT INTO call_logs (lead_id, call_datetime, call_outcome, created_at, updated_at) VALUES (1, ?, 'DNP', ?, ?)",
      )
      .run(TEST_NOW, TEST_NOW, TEST_NOW);
    old
      .prepare(
        "INSERT INTO activities (lead_id, activity_type, activity_title, activity_datetime, created_at) VALUES (1, 'Call', 'Called', ?, ?)",
      )
      .run(TEST_NOW, TEST_NOW);
    old.close();

    const upgraded = initializeDatabase(file, { backupDir: path.join(dir, 'backups') });
    try {
      expect(upgraded.migration.applied).toEqual([6]);
      expect(getSchemaVersion(upgraded.db)).toBe(6);
      expect(upgraded.db.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 1 });
      expect(upgraded.db.prepare('SELECT COUNT(*) AS n FROM call_logs').get()).toEqual({ n: 1 });
      expect(upgraded.db.prepare('SELECT COUNT(*) AS n FROM activities').get()).toEqual({ n: 1 });
      expect(upgraded.db.prepare('SELECT deleting FROM maintenance_flag').all()).toEqual([{ deleting: 0 }]);
      expect(() => upgraded.db.prepare('DELETE FROM call_logs').run()).toThrow(/cannot be deleted/);
      expect(() => upgraded.db.prepare('DELETE FROM activities').run()).toThrow(/cannot be deleted/);
      expect(() => upgraded.db.prepare('DELETE FROM leads').run()).toThrow(/Archive the lead/);
      expect(() => upgraded.db.prepare("UPDATE call_logs SET call_outcome = 'X'").run()).toThrow(/cannot be changed/);
    } finally {
      upgraded.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows only one flag row holding 0 or 1', () => {
    expect(() => db.prepare('INSERT INTO maintenance_flag (id, deleting) VALUES (2, 0)').run()).toThrow();
    expect(() => db.prepare('UPDATE maintenance_flag SET deleting = 2').run()).toThrow();
  });
});

describe('delete selected leads', () => {
  it('removes the leads and everything linked to them, and nothing else', () => {
    const { a, b, c, d } = standardSet();
    addStandaloneReminder();
    const result = deleteLeads(db, [a, c], options);

    expect(result.removed).toEqual({ leads: 2, calls: 6, followups: 3, reminders: 4, meetings: 1, activities: 4 });
    expect(count('leads', `id IN (${a}, ${c})`)).toBe(0);
    for (const table of ['call_logs', 'followups', 'meetings', 'activities', 'reminders']) {
      expect(count(table, `lead_id IN (${a}, ${c})`)).toBe(0);
    }

    // What belongs to the other leads is untouched.
    expect(count('leads')).toBe(2);
    expect(count('leads', `id IN (${b}, ${d})`)).toBe(2);
    expect(count('call_logs')).toBe(2);
    expect(count('meetings')).toBe(1);
    expect(count('followups')).toBe(0);
    expect(count('activities')).toBe(0);
    // The meeting reminder of lead D and the reminder that belongs to no lead.
    expect(count('reminders')).toBe(2);
    expect(count('reminders', 'lead_id IS NULL')).toBe(1);
    // Companies and uploads stay.
    expect(count('companies')).toBe(4);
    expect(count('import_batches')).toBe(2);
    expect(flag()).toBe(0);
  });

  it('ignores ids that no longer exist, and says so when none are left', () => {
    const { a } = standardSet();
    expect(deleteLeads(db, [a, 99999], options).removed.leads).toBe(1);
    expect(() => deleteLeads(db, [a, 99999], options)).toThrow(/no longer in the app/);
    expect(flag()).toBe(0);
  });

  it('counts a repeated id once', () => {
    const { b } = standardSet();
    expect(previewDeleteLeads(db, [b, b, b]).leads).toBe(1);
    expect(deleteLeads(db, [b, b], options).removed.leads).toBe(1);
  });

  it('copes with a very large selection', () => {
    const ids: number[] = [];
    db.transaction(() => {
      for (let i = 0; i < 3000; i++) ids.push(addLead(`Lead ${i}`));
    })();
    expect(deleteLeads(db, ids, options).removed.leads).toBe(3000);
    expect(count('leads')).toBe(0);
  });
});

describe('delete the leads of one upload', () => {
  it('removes only the leads of that upload and keeps its row, with no leads left', () => {
    const { first, second, a, b, c, d } = standardSet();
    const result = deleteUploadLeads(db, first, options);
    expect(result.removed).toEqual({ leads: 2, calls: 3, followups: 1, meetings: 1, reminders: 2, activities: 3 });
    expect(count('leads', `id IN (${a}, ${b})`)).toBe(0);
    expect(count('leads', `id IN (${c}, ${d})`)).toBe(2);
    expect(count('call_logs')).toBe(5);
    expect(listImportBatches(db).map((x) => [x.id, x.leadCount])).toEqual([
      [second, 1],
      [first, 0],
    ]);
  });

  it('refuses an unknown upload and an upload with no leads left', () => {
    const { first } = standardSet();
    expect(() => deleteUploadLeads(db, 999, options)).toThrow(/no longer in the list/);
    expect(() => previewDeleteUpload(db, 999)).toThrow(/no longer in the list/);
    deleteUploadLeads(db, first, options);
    expect(() => deleteUploadLeads(db, first, options)).toThrow(/no leads from this upload left/);
  });
});

describe('delete all leads', () => {
  it('removes every lead with its history and keeps companies, uploads, settings and templates', () => {
    standardSet();
    createTemplate(db, { kind: 'email', name: 'Intro', category: 'Introduction', subject: 'Hi', body: 'Hello' }, NOW);
    setSetting(db, 'date_format', 'yyyy-MM-dd');
    addStandaloneReminder();
    const result = deleteAllLeads(db, options);
    expect(result.removed.leads).toBe(4);
    for (const table of ['leads', 'call_logs', 'followups', 'meetings', 'activities']) expect(count(table)).toBe(0);
    expect(count('reminders')).toBe(1);
    expect(count('companies')).toBe(4);
    expect(count('import_batches')).toBe(2);
    expect(count('email_templates')).toBe(1);
    expect(getAllSettings(db).date_format).toBe('yyyy-MM-dd');
  });

  it('says so when there is nothing to delete', () => {
    expect(() => deleteAllLeads(db, options)).toThrow(/no leads to delete/);
  });
});

describe('the call-permanence rule', () => {
  it('still refuses to delete or change a call, a lead or an activity by direct SQL', () => {
    const { a } = standardSet();
    expect(() => db.prepare('DELETE FROM call_logs WHERE lead_id = ?').run(a)).toThrow(/cannot be deleted/);
    expect(() => db.prepare('DELETE FROM activities WHERE lead_id = ?').run(a)).toThrow(/cannot be deleted/);
    expect(() => db.prepare('DELETE FROM leads WHERE id = ?').run(a)).toThrow(/Archive the lead/);
    expect(() => db.prepare("UPDATE call_logs SET call_outcome = 'Connected'").run()).toThrow(/cannot be changed/);
    expect(() => db.prepare("UPDATE activities SET activity_title = 'x'").run()).toThrow(/cannot be changed/);
    // INSERT OR REPLACE deletes the old row first, so it is refused too.
    expect(() =>
      db
        .prepare(
          `INSERT OR REPLACE INTO call_logs (id, lead_id, call_datetime, call_outcome, created_at, updated_at)
           SELECT id, lead_id, call_datetime, 'Connected', created_at, updated_at FROM call_logs LIMIT 1`,
        )
        .run(),
    ).toThrow(/permanent history/);
    expect(count('call_logs', `lead_id = ${a}`)).toBe(2);
  });

  it('keeps updating a saved call blocked even while the flag is set', () => {
    const { a } = standardSet();
    db.prepare('UPDATE maintenance_flag SET deleting = 1').run();
    try {
      expect(() => db.prepare("UPDATE call_logs SET call_outcome = 'Connected' WHERE lead_id = ?").run(a)).toThrow(
        /cannot be changed/,
      );
      expect(() => db.prepare("UPDATE activities SET activity_title = 'x'").run()).toThrow(/cannot be changed/);
    } finally {
      db.prepare('UPDATE maintenance_flag SET deleting = 0').run();
    }
  });

  it('undoes everything and clears the flag when a deletion fails half way', () => {
    const { a, c } = standardSet();
    db.exec("CREATE TEMP TRIGGER fail_on_leads BEFORE DELETE ON leads BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;");
    const snapshot = () => ({
      leads: count('leads'),
      calls: count('call_logs'),
      reminders: count('reminders'),
      meetings: count('meetings'),
      followups: count('followups'),
      activities: count('activities'),
    });
    const before = snapshot();
    expect(() => deleteLeads(db, [a, c], options)).toThrow(/simulated failure/);
    expect(snapshot()).toEqual(before);
    expect(flag()).toBe(0);
    expect(db.inTransaction).toBe(false);
    db.exec('DROP TRIGGER fail_on_leads');
    // The rule is back in force after the failure, and the same deletion works once the cause is gone.
    expect(() => db.prepare('DELETE FROM call_logs WHERE lead_id = ?').run(a)).toThrow(/cannot be deleted/);
    expect(deleteLeads(db, [a, c], options).removed.leads).toBe(2);
    expect(flag()).toBe(0);
  });

  it('has no channel that could edit or delete one call, activity, follow-up or reminder', () => {
    expect(ALL_IPC_CHANNELS.filter((c) => /^(calls|activities):(delete|update|edit|remove)/.test(c))).toEqual([]);
    expect(ALL_IPC_CHANNELS.filter((c) => /^(followups|reminders|meetings):(delete|remove)/.test(c))).toEqual([]);
    const deleting = ALL_IPC_CHANNELS.filter(
      (c) => /delete|reset/.test(c) && !/preview/.test(c) && !c.startsWith('templates:'),
    );
    expect([...deleting].sort()).toEqual(
      [
        IPC_CHANNELS.leadsDelete,
        IPC_CHANNELS.importBatchDelete,
        IPC_CHANNELS.dataDeleteAll,
        IPC_CHANNELS.dataReset,
      ].sort(),
    );
  });
});

describe('the automatic backup', () => {
  it('is made before anything is deleted and holds the data that is about to go', () => {
    const { a } = standardSet();
    const result = deleteLeads(db, [a], options);
    expect(path.basename(result.backupPath)).toMatch(/^before-delete-\d{4}-\d{2}-\d{2}-\d{6}\.db$/);
    const copy = openDatabase(result.backupPath);
    try {
      expect(copy.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 4 });
      expect(copy.prepare('SELECT COUNT(*) AS n FROM call_logs').get()).toEqual({ n: 8 });
    } finally {
      copy.close();
    }
    expect(count('leads')).toBe(3);
  });

  it('stops everything when the backup cannot be made: nothing is deleted', () => {
    const { first, a } = standardSet();
    const failing: DeletionOptions = {
      ...options,
      backup: () => {
        throw new Error('disk full');
      },
    };
    const before = { leads: count('leads'), calls: count('call_logs'), reminders: count('reminders') };
    const expectUntouched = () => {
      expect({ leads: count('leads'), calls: count('call_logs'), reminders: count('reminders') }).toEqual(before);
      expect(count('companies')).toBe(4);
      expect(count('import_batches')).toBe(2);
      expect(flag()).toBe(0);
    };
    const refused = /backup could not be made, so nothing was deleted/;
    expect(() => deleteLeads(db, [a], failing)).toThrow(refused);
    expectUntouched();
    expect(() => deleteUploadLeads(db, first, failing)).toThrow(refused);
    expectUntouched();
    expect(() => deleteAllLeads(db, failing)).toThrow(refused);
    expectUntouched();
    expect(() => resetApp(db, failing)).toThrow(refused);
    expectUntouched();
  });

  it('stops when the backup folder cannot be used', () => {
    standardSet();
    const notAFolder = path.join(t.dir, 'file.txt');
    fs.writeFileSync(notAFolder, 'x');
    expect(() => deleteAllLeads(db, { ...options, backupDir: path.join(notAFolder, 'inside') })).toThrow(
      /nothing was deleted/,
    );
    expect(count('leads')).toBe(4);
  });
});

describe('reset the app', () => {
  it('empties everything except settings and message templates', () => {
    standardSet();
    addStandaloneReminder();
    createTemplate(db, { kind: 'email', name: 'Intro', category: 'Introduction', subject: 'Hi', body: 'Hello' }, NOW);
    createTemplate(db, { kind: 'whatsapp', name: 'Ping', category: 'Introduction', subject: '', body: 'Hey' }, NOW);
    setSetting(db, 'date_format', 'yyyy-MM-dd');
    setSetting(db, 'lead_statuses', ['New', 'Interested', 'Converted', 'My Custom Status']);
    db.prepare(
      "INSERT INTO daily_reports (report_date, report_content, created_at, updated_at) VALUES ('2026-12-16', 'x', ?, ?)",
    ).run(TEST_NOW, TEST_NOW);
    const settingsBefore = getAllSettings(db);

    const result = resetApp(db, options);
    expect(result.removed).toEqual({
      leads: 4,
      calls: 8,
      followups: 3,
      reminders: 6,
      meetings: 2,
      activities: 4,
      companies: 4,
      uploads: 2,
      savedReports: 1,
    });
    for (const table of [
      'leads',
      'companies',
      'call_logs',
      'activities',
      'followups',
      'reminders',
      'meetings',
      'import_batches',
      'daily_reports',
    ]) {
      expect(count(table)).toBe(0);
    }
    expect(count('email_templates')).toBe(1);
    expect(count('whatsapp_templates')).toBe(1);
    expect(getAllSettings(db)).toEqual(settingsBefore);
    expect(getAllSettings(db).lead_statuses).toContain('My Custom Status');
    expect(flag()).toBe(0);
    expect(getSchemaVersion(db)).toBe(6);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  });

  it('behaves like a fresh start: lists, reports and dashboard are empty and fail nowhere', () => {
    standardSet();
    resetApp(db, options);
    const paging = { page: 1, pageSize: 100 };
    const leads = listLeads(db, {
      filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'all' },
      sort: { key: 'contactName', direction: 'asc' },
      ...paging,
    });
    expect(leads.total).toBe(0);
    const callFilter = { from: '', to: '', outcome: '', companyId: null, contact: '', leadStatus: '' };
    expect(listCalls(db, { filter: callFilter, sort: { key: 'at', direction: 'desc' }, ...paging }).total).toBe(0);
    const followups = { view: 'all', leadId: null, search: '', type: '', priority: '', ...paging } as const;
    expect(listFollowups(db, followups, NOW).total).toBe(0);
    const meetings = { view: 'all', leadId: null, search: '', status: '', ...paging } as const;
    expect(listMeetings(db, meetings, NOW).total).toBe(0);
    expect(listReminders(db, { tab: 'due', leadId: null, search: '', type: '', ...paging }, NOW).total).toBe(0);
    expect(getReminderSummary(db, NOW).counts).toMatchObject({ missed: 0 });
    expect(listImportBatches(db)).toEqual([]);
    expect(listInteractions(db, { type: '', from: '', to: '', ...paging }).total).toBe(0);
    expect(JSON.stringify(getDashboard(db, NOW))).not.toMatch(/NaN|undefined/);
    expect(getPeriodReport(db, { from: '2026-12-01', to: '2026-12-31' }).metrics.calls).toBe(0);
    expect(getEodReport(db, '2026-12-17', NOW).metrics.calls).toBe(0);
    // The next upload is number 1 again, and a new lead can be added.
    expect(addBatch('again.csv')).toBe(1);
    expect(addLead('Fresh Start')).toBe(1);
  });

  it('works on an app with nothing in it', () => {
    expect(resetApp(db, options).removed).toMatchObject({ leads: 0, companies: 0, uploads: 0 });
  });
});

describe('previews match what is removed', () => {
  it('exactly, for selected leads, an upload, all leads and a reset', () => {
    const matches = (preview: () => unknown, action: () => unknown) => {
      const expected = preview();
      expect(action()).toMatchObject({ removed: expected });
    };
    let set = standardSet();
    matches(
      () => previewDeleteLeads(db, [set.a, set.b]),
      () => deleteLeads(db, [set.a, set.b], options),
    );
    matches(
      () => previewDeleteUpload(db, set.second),
      () => deleteUploadLeads(db, set.second, options),
    );
    set = standardSet();
    addStandaloneReminder();
    matches(
      () => previewDeleteAllLeads(db),
      () => deleteAllLeads(db, options),
    );
    standardSet();
    matches(
      () => previewReset(db),
      () => resetApp(db, options),
    );
  });

  it('change nothing and leave no temporary table behind', () => {
    const { a } = standardSet();
    previewDeleteLeads(db, [a]);
    previewDeleteAllLeads(db);
    previewReset(db);
    expect(count('leads')).toBe(4);
    expect(db.prepare("SELECT name FROM sqlite_temp_master WHERE type = 'table'").all()).toEqual([]);
  });
});

describe('reminders of deleted leads', () => {
  function recorder() {
    const due: number[] = [];
    const removed: number[][] = [];
    const notifier: ReminderNotifier = {
      due: (r) => due.push(...r.map((x) => x.id)),
      missed: () => undefined,
      removed: (ids) => removed.push(ids),
    };
    return { notifier, due, removed };
  }
  const timers = { setInterval: () => 1, clearInterval: () => undefined };

  it('never fire afterwards, and pending alerts are withdrawn', () => {
    let clock = new Date(2026, 11, 17, 9, 0);
    const keep = addLead('Keeper');
    const gone = addLead('Goner');
    const soon = new Date(clock.getTime() + 60 * 60_000).toISOString();
    const make = (leadId: number) =>
      createFollowup(
        db,
        { leadId, type: 'Call', title: 'Ring', description: '', scheduledAt: soon, priority: 'Medium', remind: true },
        clock,
      ).id;
    const keptFollowup = make(keep);
    make(gone);
    const keptReminder = (
      db.prepare('SELECT id FROM reminders WHERE followup_id = ?').get(keptFollowup) as { id: number }
    ).id;
    const goneReminder = (db.prepare('SELECT id FROM reminders WHERE lead_id = ?').get(gone) as { id: number }).id;

    const r = recorder();
    const engine = createReminderEngine({ db, notifier: r.notifier, now: () => clock, timers });
    engine.start();

    let told: number[] = [];
    deleteLeads(db, [gone], {
      ...options,
      onRemindersRemoved: (ids) => {
        told = ids;
        engine.removed(ids);
      },
    });
    expect(told).toEqual([goneReminder]);
    expect(r.removed).toEqual([[goneReminder]]);

    clock = new Date(clock.getTime() + 61 * 60_000);
    engine.tick();
    expect(r.due).toEqual([keptReminder]);
    engine.tick();
    expect(r.due).toEqual([keptReminder]);
    engine.stop();
  });

  it('stay quiet after a reset, also as missed reminders on the next start', () => {
    const lead = addLead('Goner');
    createFollowup(
      db,
      {
        leadId: lead,
        type: 'Call',
        title: 'Ring',
        description: '',
        scheduledAt: '2026-12-17T10:00:00.000Z',
        priority: 'Medium',
        remind: true,
      },
      new Date('2026-12-17T08:00:00.000Z'),
    );
    const hook = vi.fn();
    resetApp(db, { ...options, onRemindersRemoved: hook });
    expect(hook).toHaveBeenCalledOnce();
    const r = recorder();
    const engine = createReminderEngine({
      db,
      notifier: r.notifier,
      now: () => new Date('2026-12-18T10:00:00.000Z'),
      timers,
    });
    expect(engine.start()).toEqual([]);
    expect(r.due).toEqual([]);
    engine.stop();
  });

  it('are not announced when nothing was removed', () => {
    const hook = vi.fn();
    const lead = addLead('No reminders');
    deleteLeads(db, [lead], { ...options, onRemindersRemoved: hook });
    expect(hook).not.toHaveBeenCalled();
  });

  it('do not undo a deletion if withdrawing the alerts fails', () => {
    const lead = addLead('With reminder', { followups: 1 });
    const logged: string[] = [];
    const result = deleteLeads(db, [lead], {
      ...options,
      onRemindersRemoved: () => {
        throw new Error('window gone');
      },
      logError: (message) => logged.push(message),
    });
    expect(result.removed.leads).toBe(1);
    expect(count('leads')).toBe(0);
    expect(logged).toHaveLength(1);
  });
});

describe('IPC input schemas', () => {
  const ok = (channel: keyof typeof ipcInputSchemas, value: unknown) =>
    ipcInputSchemas[channel].safeParse(value).success;

  it('accept the real shapes', () => {
    expect(ok(IPC_CHANNELS.leadsDelete, { ids: [1, 2, 3] })).toBe(true);
    expect(ok(IPC_CHANNELS.leadsDeletePreview, { ids: [1] })).toBe(true);
    expect(ok(IPC_CHANNELS.importBatchDelete, { batchId: 4 })).toBe(true);
    expect(ok(IPC_CHANNELS.importBatchDeletePreview, { batchId: 4 })).toBe(true);
    expect(ok(IPC_CHANNELS.dataDeleteAll, { confirm: 'DELETE' })).toBe(true);
    expect(ok(IPC_CHANNELS.dataReset, { confirm: 'RESET' })).toBe(true);
    expect(ok(IPC_CHANNELS.importBatchesList, undefined)).toBe(true);
    expect(ok(IPC_CHANNELS.dataDeleteAllPreview, undefined)).toBe(true);
    expect(ok(IPC_CHANNELS.dataResetPreview, undefined)).toBe(true);
  });

  it('reject bad ids, too many ids and extra fields', () => {
    const tooMany = Array.from({ length: MAX_BULK_IDS + 1 }, (_, i) => i + 1);
    for (const channel of [IPC_CHANNELS.leadsDelete, IPC_CHANNELS.leadsDeletePreview] as const) {
      expect(ok(channel, { ids: [] })).toBe(false);
      expect(ok(channel, { ids: tooMany })).toBe(false);
      expect(ok(channel, { ids: [0] })).toBe(false);
      expect(ok(channel, { ids: [-1] })).toBe(false);
      expect(ok(channel, { ids: [1.5] })).toBe(false);
      expect(ok(channel, { ids: ['1'] })).toBe(false);
      expect(ok(channel, { ids: [1], all: true })).toBe(false);
      expect(ok(channel, { ids: null })).toBe(false);
      expect(ok(channel, undefined)).toBe(false);
    }
    expect(ok(IPC_CHANNELS.leadsDelete, { ids: tooMany.slice(0, MAX_BULK_IDS) })).toBe(true);
  });

  it('reject a bad upload id', () => {
    for (const channel of [IPC_CHANNELS.importBatchDelete, IPC_CHANNELS.importBatchDeletePreview] as const) {
      for (const bad of [{}, { batchId: 0 }, { batchId: '3' }, { batchId: 1.2 }, { batchId: 1, extra: 1 }, { id: 1 }, null]) {
        expect(ok(channel, bad)).toBe(false);
      }
    }
  });

  it('need the exact word for delete-all and reset', () => {
    const wrongForDelete = [{}, { confirm: 'delete' }, { confirm: 'RESET' }, { confirm: ' DELETE' }, { confirm: true }];
    for (const bad of [...wrongForDelete, { confirm: 'DELETE', x: 1 }]) {
      expect(ok(IPC_CHANNELS.dataDeleteAll, bad)).toBe(false);
    }
    const wrongForReset = [{}, { confirm: 'reset' }, { confirm: 'DELETE' }, { confirm: 'RESET ' }, { confirm: 1 }];
    for (const bad of [...wrongForReset, { confirm: 'RESET', x: 1 }]) {
      expect(ok(IPC_CHANNELS.dataReset, bad)).toBe(false);
    }
  });

  it('take no payload where none is expected', () => {
    for (const channel of [
      IPC_CHANNELS.importBatchesList,
      IPC_CHANNELS.dataDeleteAllPreview,
      IPC_CHANNELS.dataResetPreview,
    ] as const) {
      expect(ok(channel, {})).toBe(false);
      expect(ok(channel, { confirm: 'RESET' })).toBe(false);
    }
  });
});
