import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../database/migrate';
import { MIGRATIONS } from '../../database/migrations';
import { setSetting } from '../../database/repositories/settings.repository';
import { recordActivity } from '../../electron/services/activities.service';
import { getCallFilterOptions, listCalls, logCall } from '../../electron/services/calls.service';
import { createLead, getLeadDetail, setLeadArchived, setLeadStatus, updateLead } from '../../electron/services/leads.service';
import {
  logCallSchema,
  recordActivitySchema,
  type CallFilter,
  type CallListQuery,
  type LogCallInput,
} from '../../shared/schemas/activity';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, insertLead, TEST_NOW, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let asha: number;
let rohan: number;

function save(input: Parameters<typeof leadInput>[0]): number {
  const result = createLead(t.db, leadInput(input), { allowDuplicate: true });
  if (result.status !== 'saved') throw new Error('not saved');
  return result.id;
}

beforeEach(() => {
  t = createTestDatabase();
  asha = save({ contactName: 'Asha Verma', mobileNumber: '+91 90000 00001', company: { name: 'Acme Steel' } });
  rohan = save({ contactName: 'Rohan Élan', mobileNumber: '9000000002', company: { name: 'Bright Foods' } });
});
afterEach(() => t.cleanup());

/** A local time on a given day, as the UTC timestamp the form would send. */
const local = (day: number, hour: number, minute = 0) => new Date(2026, 0, day, hour, minute).toISOString();

const call = (leadId: number, overrides: Partial<LogCallInput> = {}): LogCallInput => ({
  leadId,
  at: local(10, 11),
  outcome: 'DNP',
  notes: '',
  prospectResponse: '',
  interestLevel: '',
  nextAction: '',
  followupRequired: false,
  ...overrides,
});

const everything: CallFilter = { from: '', to: '', outcome: '', companyId: null, contact: '', leadStatus: '' };
const list = (filter: Partial<CallFilter> = {}, query: Partial<CallListQuery> = {}) =>
  listCalls(t.db, {
    filter: { ...everything, ...filter },
    sort: { key: 'at', direction: 'desc' },
    page: 1,
    pageSize: 25,
    ...query,
  });
const count = (table: string) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const lastContacted = (id: number) => getLeadDetail(t.db, id).lead.lastContactedAt;

describe('logging a call', () => {
  it('saves everything that was captured', () => {
    logCall(
      t.db,
      call(asha, {
        outcome: 'Connected',
        notes: 'Spoke for five minutes',
        prospectResponse: 'Wants a price list',
        interestLevel: 'High',
        nextAction: 'Email the price list',
        followupRequired: true,
      }),
    );
    expect(getLeadDetail(t.db, asha).calls).toEqual([
      {
        id: 1,
        at: local(10, 11),
        outcome: 'Connected',
        notes: 'Spoke for five minutes',
        prospectResponse: 'Wants a price list',
        interestLevel: 'High',
        nextAction: 'Email the price list',
        followupRequired: true,
      },
    ]);
  });

  it('keeps every attempt as a separate record', () => {
    const first = logCall(t.db, call(asha));
    const second = logCall(t.db, call(asha));
    const third = logCall(t.db, call(asha, { outcome: 'Connected', at: local(11, 9) }));
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);
    expect(getLeadDetail(t.db, asha).calls.map((c) => c.outcome)).toEqual(['Connected', 'DNP', 'DNP']);
  });

  it('writes the timeline entry, linked to the call', () => {
    const { id } = logCall(t.db, call(asha, { outcome: 'Busy', notes: 'Try later', nextAction: 'Call at 4' }));
    expect(getLeadDetail(t.db, asha).activities.find((a) => a.type === 'Call')).toMatchObject({
      title: 'Call: Busy',
      description: 'Try later\nNext action: Call at 4',
      at: local(10, 11),
    });
    expect(
      t.db.prepare("SELECT related_entity, related_id FROM activities WHERE activity_type = 'Call'").get(),
    ).toEqual({ related_entity: 'call_log', related_id: id });
  });

  it('sets last contacted, and never moves it back for a call entered late', () => {
    expect(lastContacted(asha)).toBeNull();
    logCall(t.db, call(asha, { at: local(10, 11) }));
    expect(lastContacted(asha)).toBe(local(10, 11));
    logCall(t.db, call(asha, { at: local(5, 11) }));
    expect(lastContacted(asha)).toBe(local(10, 11));
    logCall(t.db, call(asha, { at: local(12, 11) }));
    expect(lastContacted(asha)).toBe(local(12, 11));
    expect(lastContacted(rohan)).toBeNull();
  });

  it('keeps last contacted when the lead is edited afterwards', () => {
    logCall(t.db, call(asha));
    updateLead(t.db, asha, leadInput({ contactName: 'Asha V', company: { name: 'Acme Steel' } }), { allowDuplicate: true });
    expect(lastContacted(asha)).toBe(local(10, 11));
  });

  it('records that a follow-up is needed without creating one yet', () => {
    logCall(t.db, call(asha, { followupRequired: true }));
    expect(list().items[0]!.followupRequired).toBe(true);
    expect(count('followups') + count('reminders')).toBe(0);
  });

  it('does not change the lead status by itself', () => {
    logCall(t.db, call(asha, { outcome: 'Interested' }));
    expect(getLeadDetail(t.db, asha).lead.leadStatus).toBe('New');
  });

  it('takes its outcomes from settings', () => {
    expect(() => logCall(t.db, call(asha, { outcome: 'Left voicemail' }))).toThrow(/not one of the call outcomes/);
    setSetting(t.db, 'call_outcomes', ['Left voicemail']);
    logCall(t.db, call(asha, { outcome: 'Left voicemail' }));
    expect(() => logCall(t.db, call(asha, { outcome: 'DNP' }))).toThrow(/not one of/);
  });

  it('refuses a missing or archived lead and a time in the future', () => {
    expect(() => logCall(t.db, call(999))).toThrow(/could not be found/);
    expect(() => logCall(t.db, call(asha, { at: new Date(Date.now() + 3_600_000).toISOString() }))).toThrow(/future/);
    setLeadArchived(t.db, asha, true);
    expect(() => logCall(t.db, call(asha))).toThrow(/archived/);
    expect(count('call_logs')).toBe(0);
  });

  it('saves nothing at all if any part fails', () => {
    t.db.exec("CREATE TRIGGER test_fail BEFORE INSERT ON activities BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    expect(() => logCall(t.db, call(asha))).toThrow(/disk full/);
    expect(count('call_logs')).toBe(0);
    expect(lastContacted(asha)).toBeNull();
  });

  it('validates the form input', () => {
    expect(logCallSchema.safeParse(call(asha)).success).toBe(true);
    for (const bad of [{ outcome: '' }, { at: '' }, { at: 'yesterday' }, { interestLevel: 'Huge' }]) {
      expect(logCallSchema.safeParse({ ...call(asha), ...bad }).success).toBe(false);
    }
  });
});

describe('call records are never overwritten (database rules)', () => {
  beforeEach(() => {
    logCall(t.db, call(asha, { notes: 'Original' }));
  });
  const row = () => t.db.prepare('SELECT * FROM call_logs').all();

  it.each([
    "UPDATE call_logs SET call_outcome = 'Connected'",
    "UPDATE call_logs SET call_notes = 'Rewritten'",
    'UPDATE call_logs SET lead_id = lead_id + 1',
    "UPDATE OR REPLACE call_logs SET call_datetime = '2020-01-01T00:00:00.000Z'",
    `INSERT INTO call_logs (id, lead_id, call_datetime, call_outcome, created_at, updated_at)
     VALUES (1, 1, 'x', 'Connected', 'x', 'x') ON CONFLICT (id) DO UPDATE SET call_outcome = 'Connected'`,
    `INSERT OR REPLACE INTO call_logs (id, lead_id, call_datetime, call_outcome, created_at, updated_at)
     VALUES (1, 1, 'x', 'Connected', 'x', 'x')`,
    'DELETE FROM call_logs',
  ])('rejects %s', (sql) => {
    const before = row();
    expect(() => t.db.exec(sql)).toThrow(/Call records are permanent history/);
    expect(row()).toEqual(before);
  });
});

describe('manual records', () => {
  const record = (type: 'Email' | 'WhatsApp' | 'LinkedIn' | 'Note', summary: string, details = '', at = local(8, 9)) =>
    recordActivity(t.db, { leadId: asha, type, at, summary, details });

  it.each(['Email', 'WhatsApp', 'LinkedIn'] as const)('records %s on the timeline and as contact', (type) => {
    record(type, 'Sent our profile', 'Two pages');
    expect(getLeadDetail(t.db, asha).activities.find((a) => a.type === type)).toMatchObject({
      title: `${type}: Sent our profile`,
      description: 'Two pages',
      at: local(8, 9),
    });
    expect(lastContacted(asha)).toBe(local(8, 9));
  });

  it('records a note without counting it as contact', () => {
    record('Note', '', 'Prefers mornings');
    expect(getLeadDetail(t.db, asha).activities.find((a) => a.type === 'Note')).toMatchObject({
      title: 'Note',
      description: 'Prefers mornings',
    });
    expect(lastContacted(asha)).toBeNull();
  });

  it('refuses the future and archived leads', () => {
    expect(() => record('Email', 'x', '', new Date(Date.now() + 3_600_000).toISOString())).toThrow(/future/);
    setLeadArchived(t.db, asha, true);
    expect(() => record('Email', 'x')).toThrow(/archived/);
  });

  it('needs a summary, or the text of a note', () => {
    const base = { leadId: asha, at: local(8, 9), summary: '', details: '' };
    expect(recordActivitySchema.safeParse({ ...base, type: 'Email' }).success).toBe(false);
    expect(recordActivitySchema.safeParse({ ...base, type: 'Note' }).success).toBe(false);
    expect(recordActivitySchema.safeParse({ ...base, type: 'Note', details: 'x' }).success).toBe(true);
    expect(recordActivitySchema.safeParse({ ...base, type: 'Call', summary: 'x' }).success).toBe(false);
  });
});

describe('call history filters', () => {
  beforeEach(() => {
    // Either side of local midnight, so the day filter is tested at its edges.
    logCall(t.db, call(asha, { at: local(9, 23, 59), outcome: 'DNP' }));
    logCall(t.db, call(asha, { at: local(10, 0, 0), outcome: 'Connected' }));
    logCall(t.db, call(rohan, { at: local(10, 23, 59), outcome: 'DNP' }));
    logCall(t.db, call(rohan, { at: local(11, 0, 0), outcome: 'Busy' }));
    setLeadStatus(t.db, [rohan], 'Interested');
  });
  const times = (filter: Partial<CallFilter>) => list(filter).items.map((c) => c.at);

  it('lists newest first with who was called', () => {
    expect(list().items[0]).toMatchObject({
      leadId: rohan,
      contactName: 'Rohan Élan',
      companyName: 'Bright Foods',
      leadStatus: 'Interested',
      outcome: 'Busy',
    });
    expect(list().total).toBe(4);
  });

  it('by date, using whole local days', () => {
    expect(times({ from: '2026-01-10', to: '2026-01-10' })).toEqual([local(10, 23, 59), local(10, 0, 0)]);
    expect(times({ from: '2026-01-11' })).toEqual([local(11, 0, 0)]);
    expect(times({ to: '2026-01-09' })).toEqual([local(9, 23, 59)]);
  });

  it('by outcome, company, contact and lead status', () => {
    const acme = getLeadDetail(t.db, asha).company!.id;
    expect(list({ outcome: 'DNP' }).total).toBe(2);
    expect(list({ companyId: acme }).items.map((c) => c.leadId)).toEqual([asha, asha]);
    expect(list({ contact: 'rohan é' }).total).toBe(2);
    expect(list({ contact: '00001' }).total).toBe(2);
    expect(list({ contact: '%' }).total).toBe(0);
    expect(list({ leadStatus: 'Interested' }).items.map((c) => c.leadId)).toEqual([rohan, rohan]);
  });

  it('combined', () => {
    expect(list({ outcome: 'DNP', leadStatus: 'Interested', from: '2026-01-10' }).total).toBe(1);
    expect(list({ outcome: 'Busy', contact: 'Asha' }).total).toBe(0);
  });

  it('with sorting and pages', () => {
    const first = list({}, { sort: { key: 'contactName', direction: 'asc' }, pageSize: 3 });
    const second = list({}, { sort: { key: 'contactName', direction: 'asc' }, pageSize: 3, page: 2 });
    expect(first.items.map((c) => c.contactName)).toEqual(['Asha Verma', 'Asha Verma', 'Rohan Élan']);
    expect(second.items).toHaveLength(1);
    expect(new Set([...first.items, ...second.items].map((c) => c.id)).size).toBe(4);
    expect(list({}, { page: 9 }).page).toBe(1);
  });

  it('keeps showing calls of archived leads', () => {
    setLeadArchived(t.db, asha, true);
    expect(list({ contact: 'Asha' }).items.map((c) => c.leadArchived)).toEqual([true, true]);
  });

  it('offers the configured values and any older ones still in use', () => {
    setSetting(t.db, 'call_outcomes', ['Connected']);
    const options = getCallFilterOptions(t.db);
    expect(options.outcomes).toEqual(['Connected', 'Busy', 'DNP']);
    expect(options.companies.map((c) => c.name)).toEqual(['Acme Steel', 'Bright Foods']);
    expect(options.leadStatuses).toContain('Interested');
  });
});

describe('upgrading an existing database', () => {
  it('keeps saved calls and starts protecting them', () => {
    const old = createTestDatabase({ migrate: false });
    try {
      runMigrations(old.db, { migrations: MIGRATIONS.slice(0, 2) });
      const lead = insertLead(old.db);
      old.db
        .prepare('INSERT INTO call_logs (lead_id, call_datetime, call_outcome, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(lead, TEST_NOW, 'DNP', TEST_NOW, TEST_NOW);

      const result = runMigrations(old.db, { backupDir: old.dir });
      expect(result).toMatchObject({ previousVersion: 2, currentVersion: MIGRATIONS.at(-1)!.version });
      expect(result.backupPath).not.toBeNull();
      expect(old.db.prepare('SELECT call_outcome FROM call_logs').all()).toEqual([{ call_outcome: 'DNP' }]);
      expect(() => old.db.exec("UPDATE call_logs SET call_outcome = 'Connected'")).toThrow(/permanent history/);
    } finally {
      old.cleanup();
    }
  });
});
