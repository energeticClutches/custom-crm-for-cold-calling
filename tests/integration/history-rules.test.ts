import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { archiveLead, unarchiveLead } from '../../database/repositories/leads.repository';
import { createTestDatabase, insertCompany, insertLead, TEST_NOW, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

function addCall(leadId: number, outcome = 'DNP'): number {
  return Number(
    t.db
      .prepare(
        'INSERT INTO call_logs (lead_id, call_datetime, call_outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(leadId, TEST_NOW, outcome, TEST_NOW, TEST_NOW).lastInsertRowid,
  );
}

function addActivity(leadId: number): number {
  return Number(
    t.db
      .prepare(
        `INSERT INTO activities (lead_id, activity_type, activity_title, activity_datetime, created_at)
         VALUES (?, 'Call', 'Called', ?, ?)`,
      )
      .run(leadId, TEST_NOW, TEST_NOW).lastInsertRowid,
  );
}

function addFollowup(leadId: number): number {
  return Number(
    t.db
      .prepare(
        `INSERT INTO followups (lead_id, followup_type, title, scheduled_at, created_at, updated_at)
         VALUES (?, 'Call', 'Call back', ?, ?, ?)`,
      )
      .run(leadId, TEST_NOW, TEST_NOW, TEST_NOW).lastInsertRowid,
  );
}

describe('lead history protection', () => {
  it('never allows a lead to be hard-deleted', () => {
    const id = insertLead(t.db);
    expect(() => t.db.prepare('DELETE FROM leads WHERE id = ?').run(id)).toThrow(/archive/i);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 1 });
  });

  it('archives and restores a lead while keeping its history', () => {
    const id = insertLead(t.db);
    addCall(id);
    addActivity(id);
    expect(archiveLead(t.db, id)).toBe(true);
    const archived = t.db.prepare('SELECT archived_at FROM leads WHERE id = ?').get(id) as { archived_at: string };
    expect(archived.archived_at).toMatch(/Z$/);

    // Archiving twice keeps the original archive time.
    archiveLead(t.db, id);
    expect(t.db.prepare('SELECT archived_at FROM leads WHERE id = ?').get(id)).toEqual(archived);

    expect(t.db.prepare('SELECT COUNT(*) AS n FROM call_logs WHERE lead_id = ?').get(id)).toEqual({ n: 1 });
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM activities WHERE lead_id = ?').get(id)).toEqual({ n: 1 });

    expect(unarchiveLead(t.db, id)).toBe(true);
    expect(t.db.prepare('SELECT archived_at FROM leads WHERE id = ?').get(id)).toEqual({ archived_at: null });
    expect(archiveLead(t.db, 99999)).toBe(false);
  });

  it('keeps every call attempt as its own permanent record', () => {
    const id = insertLead(t.db);
    const first = addCall(id, 'DNP');
    const second = addCall(id, 'Connected');
    expect(first).not.toBe(second);
    expect(() => t.db.prepare('DELETE FROM call_logs WHERE id = ?').run(first)).toThrow(/cannot be deleted/);
    expect(t.db.prepare('SELECT call_outcome FROM call_logs WHERE lead_id = ? ORDER BY id').all(id)).toEqual([
      { call_outcome: 'DNP' },
      { call_outcome: 'Connected' },
    ]);
  });

  it('keeps activity history append-only', () => {
    const id = insertLead(t.db);
    const activity = addActivity(id);
    expect(() => t.db.prepare("UPDATE activities SET activity_title = 'x' WHERE id = ?").run(activity)).toThrow(/append-only/);
    expect(() => t.db.prepare('DELETE FROM activities WHERE id = ?').run(activity)).toThrow(/append-only/);
  });
});

describe('referential integrity', () => {
  it('rejects child rows that point to a missing lead', () => {
    expect(() => addCall(424242)).toThrow(/FOREIGN KEY/);
    expect(() => addFollowup(424242)).toThrow(/FOREIGN KEY/);
  });

  it('refuses to delete a company that still has leads', () => {
    const companyId = insertCompany(t.db);
    insertLead(t.db, { companyId });
    expect(() => t.db.prepare('DELETE FROM companies WHERE id = ?').run(companyId)).toThrow(/FOREIGN KEY/);
  });

  it('allows at most one reminder per follow-up and per meeting', () => {
    const lead = insertLead(t.db);
    const followup = addFollowup(lead);
    const insertReminder = t.db.prepare(
      `INSERT INTO reminders (lead_id, followup_id, title, reminder_type, scheduled_at, created_at, updated_at)
       VALUES (?, ?, 'Call back', 'Call', ?, ?, ?)`,
    );
    insertReminder.run(lead, followup, TEST_NOW, TEST_NOW, TEST_NOW);
    expect(() => insertReminder.run(lead, followup, TEST_NOW, TEST_NOW, TEST_NOW)).toThrow(/UNIQUE/);
    // Stand-alone reminders (no follow-up) are not limited.
    insertReminder.run(lead, null, TEST_NOW, TEST_NOW, TEST_NOW);
    insertReminder.run(lead, null, TEST_NOW, TEST_NOW, TEST_NOW);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM reminders').get()).toEqual({ n: 3 });
  });
});

describe('column constraints', () => {
  it('rejects blank names and invalid fixed values', () => {
    const lead = insertLead(t.db);
    expect(() => insertLead(t.db, { contactName: '   ' })).toThrow(/CHECK/);
    expect(() =>
      t.db
        .prepare(
          `INSERT INTO followups (lead_id, followup_type, title, scheduled_at, priority, created_at, updated_at)
           VALUES (?, 'Call', 'x', ?, 'Urgent', ?, ?)`,
        )
        .run(lead, TEST_NOW, TEST_NOW, TEST_NOW),
    ).toThrow(/CHECK/);
    expect(() =>
      t.db
        .prepare(
          `INSERT INTO meetings (lead_id, meeting_title, meeting_datetime, meeting_status, created_at, updated_at)
           VALUES (?, 'Demo', ?, 'Maybe', ?, ?)`,
        )
        .run(lead, TEST_NOW, TEST_NOW, TEST_NOW),
    ).toThrow(/CHECK/);
    expect(() =>
      t.db
        .prepare(`INSERT INTO daily_reports (report_date, metrics_snapshot, created_at, updated_at) VALUES ('2026-12-10', 'not json', ?, ?)`)
        .run(TEST_NOW, TEST_NOW),
    ).toThrow(/CHECK/);
  });

  it('allows only one EOD report per calendar day', () => {
    const insert = t.db.prepare(
      `INSERT INTO daily_reports (report_date, created_at, updated_at) VALUES (?, ?, ?)`,
    );
    insert.run('2026-12-10', TEST_NOW, TEST_NOW);
    expect(() => insert.run('2026-12-10', TEST_NOW, TEST_NOW)).toThrow(/UNIQUE/);
    expect(() => insert.run('10/12/2026', TEST_NOW, TEST_NOW)).toThrow(/CHECK/);
  });
});

describe('transactions', () => {
  it('roll back every statement when one fails', () => {
    const lead = insertLead(t.db);
    const logCallWithActivity = t.db.transaction((leadId: number, failAfterCall: boolean) => {
      addCall(leadId);
      if (failAfterCall) throw new Error('simulated failure');
      addActivity(leadId);
    });
    expect(() => logCallWithActivity(lead, true)).toThrow('simulated failure');
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM call_logs').get()).toEqual({ n: 0 });
    logCallWithActivity(lead, false);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM call_logs').get()).toEqual({ n: 1 });
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM activities').get()).toEqual({ n: 1 });
  });

  it('treats parameter values as data, never as SQL', () => {
    const hostile = "Robert'); DROP TABLE leads; --";
    const id = insertLead(t.db, { contactName: hostile });
    expect(t.db.prepare('SELECT contact_name FROM leads WHERE id = ?').get(id)).toEqual({ contact_name: hostile });
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'leads'").get()).toEqual({ n: 1 });
  });
});
