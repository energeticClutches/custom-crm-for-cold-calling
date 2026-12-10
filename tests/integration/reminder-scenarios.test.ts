import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase, type Db } from '../../database';
import { setLeadArchived, createLead, getLeadDetail } from '../../electron/services/leads.service';
import { createReminderEngine, type ReminderNotifier } from '../../electron/services/reminder-engine';
import {
  completeReminderTask,
  createFollowup,
  finishFollowup,
  listFollowups,
  rescheduleFollowup,
  rescheduleReminderTask,
  snoozeFollowup,
  updateFollowup,
} from '../../electron/services/followups.service';
import {
  createReminder,
  dismissReminder,
  getReminderSummary,
  listReminders,
  snoozeReminder,
} from '../../electron/services/reminders.service';
import type { CreateFollowupInput, ReminderListQuery } from '../../shared/schemas/followup';
import type { ReminderItem } from '../../shared/types/followups';
import { applyQuickChoice } from '../../shared/utils/schedule';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/**
 * The required reminder scenarios (A-H), run on an injected clock: no real waiting.
 * "Open" and "closed" are an engine that is running or not; a restart reopens the
 * same database file, exactly as the app does.
 */

let t: TestDatabase;
let db: Db;
let leadId: number;
let clock: Date;

const MIN = 60_000;
const at = (offsetMinutes: number, base = START) => new Date(base.getTime() + offsetMinutes * MIN);
/** 10 December 2026, 10:00 local time. */
const START = new Date(2026, 11, 10, 10, 0);

function recorder() {
  const due: ReminderItem[][] = [];
  const missed: ReminderItem[][] = [];
  const notifier: ReminderNotifier = { due: (r) => due.push(r), missed: (r) => missed.push(r) };
  const dueIds = () => due.flat().map((r) => r.id);
  return { notifier, due, missed, dueIds };
}

/** An engine whose timer never fires by itself: the test calls tick(). */
function openApp(notifier: ReminderNotifier) {
  const engine = createReminderEngine({
    db,
    notifier,
    now: () => clock,
    timers: { setInterval: () => 1, clearInterval: () => undefined },
  });
  engine.start();
  return engine;
}

/** Quits (closes the database) and starts again on the same file. */
function restart(): void {
  db.close();
  db = initializeDatabase(t.file, { backupDir: path.join(t.dir, 'backups') }).db;
}

function followup(overrides: Partial<CreateFollowupInput> = {}): number {
  return createFollowup(
    db,
    {
      leadId,
      type: 'Call',
      title: 'Call back about pricing',
      description: '',
      scheduledAt: at(60).toISOString(),
      priority: 'Medium',
      remind: true,
      ...overrides,
    },
    clock,
  ).id;
}

const reminderOf = (followupId: number) =>
  (db.prepare('SELECT id FROM reminders WHERE followup_id = ?').get(followupId) as { id: number }).id;

const tab = (name: ReminderListQuery['tab']) =>
  listReminders(db, { tab: name, leadId: null, search: '', type: '', page: 1, pageSize: 100 }, clock).items;

beforeEach(() => {
  t = createTestDatabase();
  db = t.db;
  clock = START;
  const saved = createLead(db, leadInput({ contactName: 'Test Contact', company: { name: 'Synthetic Co' } }), {
    allowDuplicate: true,
  });
  if (saved.status !== 'saved') throw new Error('lead not saved');
  leadId = saved.id;
});
afterEach(() => {
  if (db.open) db.close();
  t.cleanup();
});

describe('reminder scenarios', () => {
  it('A: alerts once when it falls due while the app is open', () => {
    const r = recorder();
    const engine = openApp(r.notifier);
    const id = reminderOf(followup());

    clock = at(59);
    engine.tick();
    expect(r.dueIds()).toEqual([]);

    clock = at(60);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);
    expect(r.due[0]![0]).toMatchObject({ title: 'Call back about pricing', contactName: 'Test Contact', state: 'Due' });

    clock = at(61);
    engine.tick();
    clock = at(600);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);
  });

  it('B: the engine alerts regardless of the window (minimised windows are covered in reminder-notifier.test.ts)', () => {
    // The engine has no window: it runs in the main process for as long as the app runs.
    const r = recorder();
    const engine = openApp(r.notifier);
    const id = reminderOf(followup());
    clock = at(60);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);
  });

  it('C: does not alert while the app is closed; D: shows it as missed on reopening', () => {
    const first = recorder();
    const engine = openApp(first.notifier);
    const id = reminderOf(followup());
    clock = at(10);
    engine.tick();
    engine.stop();
    restart(); // closed from 10:10 ...

    clock = at(180); // ... reopened at 13:00, after the 11:00 reminder
    const second = recorder();
    const reopened = openApp(second.notifier);
    expect(first.dueIds()).toEqual([]);
    expect(second.dueIds()).toEqual([]); // no "due now" alert for something that happened while closed
    expect(second.missed.flat().map((m) => m.id)).toEqual([id]);

    // D: shown as missed, with the original time, not completed or discarded.
    const missed = tab('missed');
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatchObject({ id, missed: true, state: 'Due', scheduledAt: at(60).toISOString() });
    expect(tab('due')).toEqual([]);
    expect(getReminderSummary(db, clock).attention).toBe(1);

    // Still missed after more checks and another restart, until handled.
    clock = at(240);
    reopened.tick();
    reopened.stop();
    restart();
    clock = at(60 * 24 + 60); // next day
    const third = recorder();
    openApp(third.notifier);
    expect(third.dueIds()).toEqual([]);
    expect(third.missed).toEqual([]); // already recorded as missed, not reported again
    expect(tab('missed')[0]).toMatchObject({ id, missed: true, state: 'Overdue' });
    expect(listFollowups(db, { view: 'overdue', leadId: null, search: '', type: '', priority: '', page: 1, pageSize: 25 }, clock).total).toBe(1);

    // Dismissing does not handle it.
    dismissReminder(db, id, clock);
    expect(tab('missed')[0]).toMatchObject({ id, state: 'Overdue' });
    expect(tab('missed')[0]!.dismissedAt).not.toBeNull();
  });

  it('E: a snoozed reminder alerts again at the new time, once', () => {
    const r = recorder();
    const engine = openApp(r.notifier);
    const id = reminderOf(followup());
    clock = at(60);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);

    const snoozed = snoozeReminder(db, { id, option: '10m' }, clock);
    expect(snoozed).toMatchObject({ state: 'Snoozed', scheduledAt: at(60).toISOString(), dueAt: at(70).toISOString() });
    clock = at(69);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);
    clock = at(70);
    engine.tick();
    expect(r.dueIds()).toEqual([id, id]);
    clock = at(75);
    engine.tick();
    expect(r.dueIds()).toEqual([id, id]);

    // Snoozing a missed reminder works the same way, and it is no longer "missed".
    snoozeFollowup(db, { id: (db.prepare('SELECT followup_id AS f FROM reminders WHERE id = ?').get(id) as { f: number }).f, until: at(120).toISOString() }, clock);
    expect(tab('upcoming').map((x) => x.id)).toEqual([id]);
    clock = at(120);
    engine.tick();
    expect(r.dueIds()).toEqual([id, id, id]);
  });

  it('F: after rescheduling, the old time no longer alerts and the new one does', () => {
    const r = recorder();
    const engine = openApp(r.notifier);
    const fid = followup();
    const id = reminderOf(fid);

    rescheduleFollowup(db, fid, at(180).toISOString(), clock);
    clock = at(60);
    engine.tick();
    expect(r.dueIds()).toEqual([]);
    clock = at(180);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);

    // Rescheduling from the reminder moves the follow-up too, using the same reminder.
    rescheduleReminderTask(db, id, at(300).toISOString(), clock);
    expect(db.prepare('SELECT COUNT(*) AS n FROM reminders').get()).toEqual({ n: 1 });
    expect(getLeadDetail(db, leadId).lead.nextFollowupAt).toBe(at(300).toISOString());
    clock = at(300);
    engine.tick();
    expect(r.dueIds()).toEqual([id, id]);
  });

  it('G: a completed follow-up or reminder never alerts again', () => {
    const r = recorder();
    const engine = openApp(r.notifier);
    const done = followup();
    finishFollowup(db, done, 'Completed', clock);

    const viaReminder = followup({ title: 'Second', scheduledAt: at(30).toISOString() });
    const rid = reminderOf(viaReminder);
    snoozeReminder(db, { id: rid, option: '1h' }, at(30));
    completeReminderTask(db, rid, clock);

    const standalone = createReminder(
      db,
      { leadId, type: 'General task', title: 'Send brochure', description: '', at: at(45).toISOString() },
      clock,
    ).id;
    completeReminderTask(db, standalone, clock);

    for (const minutes of [30, 45, 60, 90, 60 * 24 * 60]) {
      clock = at(minutes);
      engine.tick();
    }
    engine.stop();
    restart();
    openApp(r.notifier);
    expect(r.dueIds()).toEqual([]);
    expect(r.missed).toEqual([]);
    expect(tab('completed').map((x) => x.id).sort()).toEqual([reminderOf(done), rid, standalone].sort());
    const followups = listFollowups(db, { view: 'completed', leadId, search: '', type: '', priority: '', page: 1, pageSize: 25 }, clock);
    expect(followups.total).toBe(2);
    expect(getLeadDetail(db, leadId).lead.nextFollowupAt).toBeNull();
  });

  it('H: a reminder two months ahead survives restarts and alerts on time', () => {
    clock = new Date(2026, 11, 31, 10, 0); // 31 December
    const target = applyQuickChoice(clock, '2m');
    expect(target).toEqual(new Date(2027, 1, 28, 10, 0)); // calendar months: 28 February
    const fid = followup({ scheduledAt: target.toISOString() });
    const id = reminderOf(fid);

    restart();
    clock = new Date(2027, 0, 15, 9, 0);
    let r = recorder();
    let engine = openApp(r.notifier);
    expect(r.missed).toEqual([]);
    expect(tab('upcoming').map((x) => x.id)).toEqual([id]);
    engine.stop();

    restart();
    clock = new Date(2027, 1, 28, 9, 30);
    r = recorder();
    engine = openApp(r.notifier);
    clock = new Date(2027, 1, 28, 9, 59);
    engine.tick();
    expect(r.dueIds()).toEqual([]);
    clock = new Date(2027, 1, 28, 10, 0);
    engine.tick();
    expect(r.dueIds()).toEqual([id]);
    expect(getLeadDetail(db, leadId).lead.nextFollowupAt).toBe(target.toISOString());
  });
});

describe('follow-up rules', () => {
  it('keeps one reminder per follow-up through edits, and turning it off cancels it', () => {
    const fid = followup();
    const fields = {
      type: 'Email',
      title: 'Email the price list',
      description: 'Synthetic',
      scheduledAt: at(120).toISOString(),
      priority: 'High' as const,
      remind: true,
    };
    updateFollowup(db, fid, fields, clock);
    updateFollowup(db, fid, { ...fields, remind: false }, clock);
    expect(db.prepare("SELECT status FROM reminders WHERE followup_id = ?").get(fid)).toEqual({ status: 'Cancelled' });
    updateFollowup(db, fid, { ...fields, remind: true }, clock);
    const rows = db.prepare('SELECT * FROM reminders').all() as { status: string; scheduled_at: string; title: string; reminder_type: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'Pending', scheduled_at: at(120).toISOString(), title: 'Email the price list', reminder_type: 'Email' });
  });

  it('editing the title does not make a delivered reminder alert again', () => {
    const r = recorder();
    const engine = openApp(r.notifier);
    const fid = followup();
    clock = at(60);
    engine.tick();
    updateFollowup(
      db,
      fid,
      { type: 'Call', title: 'New title', description: '', scheduledAt: at(60).toISOString(), priority: 'Low', remind: true },
      clock,
    );
    clock = at(61);
    engine.tick();
    expect(r.dueIds()).toHaveLength(1);
  });

  it('keeps the lead\'s next follow-up at the earliest pending one', () => {
    const later = followup({ scheduledAt: at(300).toISOString() });
    const sooner = followup({ scheduledAt: at(60).toISOString() });
    const next = () => getLeadDetail(db, leadId).lead.nextFollowupAt;
    expect(next()).toBe(at(60).toISOString());
    finishFollowup(db, sooner, 'Cancelled', clock);
    expect(next()).toBe(at(300).toISOString());
    clock = at(400); // overdue still counts as the next thing to do
    expect(next()).toBe(at(300).toISOString());
    finishFollowup(db, later, 'Completed', clock);
    expect(next()).toBeNull();
  });

  it('refuses past times, unknown types, archived leads and finished follow-ups', () => {
    expect(() => followup({ scheduledAt: at(-10).toISOString() })).toThrow('future');
    expect(() => followup({ type: 'Fax' })).toThrow('not one of the follow-up types');
    const fid = followup();
    finishFollowup(db, fid, 'Completed', clock);
    expect(() => finishFollowup(db, fid, 'Cancelled', clock)).toThrow('already completed');
    expect(() => rescheduleFollowup(db, fid, at(500).toISOString(), clock)).toThrow('already completed');
    setLeadArchived(db, leadId, true);
    expect(() => followup()).toThrow('archived');
  });

  it('snoozing a follow-up without a reminder is refused', () => {
    const fid = followup({ remind: false });
    expect(() => snoozeFollowup(db, { id: fid, option: '10m' }, clock)).toThrow('no active reminder');
  });

  it('sorts follow-ups into today, tomorrow, upcoming and overdue by local day', () => {
    followup({ title: 'later today', scheduledAt: at(60).toISOString() });
    followup({ title: 'tomorrow', scheduledAt: new Date(2026, 11, 11, 9, 0).toISOString() });
    followup({ title: 'next week', scheduledAt: new Date(2026, 11, 17, 9, 0).toISOString() });
    const counts = (now: Date) =>
      listFollowups(db, { view: 'all', leadId: null, search: '', type: '', priority: '', page: 1, pageSize: 25 }, now).counts;
    expect(counts(clock)).toMatchObject({ today: 1, tomorrow: 1, upcoming: 1, overdue: 0, all: 3 });
    expect(counts(at(120))).toMatchObject({ today: 1, overdue: 1 });
  });

  it('writes the follow-up history to the lead timeline', () => {
    const fid = followup();
    rescheduleFollowup(db, fid, at(120).toISOString(), clock);
    finishFollowup(db, fid, 'Completed', clock);
    const titles = getLeadDetail(db, leadId).activities.map((a) => a.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        'Follow-up scheduled: Call back about pricing',
        'Follow-up rescheduled: Call back about pricing',
        'Follow-up completed: Call back about pricing',
      ]),
    );
  });
});

describe('reminder engine timing', () => {
  it('wakes exactly at the next due time between interval checks, and stops cleanly', () => {
    const timeouts: { fn: () => void; ms: number }[] = [];
    let cleared = 0;
    const r = recorder();
    const engine = createReminderEngine({
      db,
      notifier: r.notifier,
      now: () => clock,
      intervalMs: 15_000,
      timers: {
        setInterval: () => 1,
        clearInterval: () => undefined,
        setTimeout: (fn, ms) => timeouts.push({ fn, ms }),
        clearTimeout: () => cleared++,
      },
    });
    engine.start();
    const id = createReminder(
      db,
      { leadId, type: 'Call', title: 'Soon', description: '', at: new Date(clock.getTime() + 5_000).toISOString() },
      clock,
    ).id;
    engine.tick();
    expect(timeouts.at(-1)!.ms).toBe(5_050);
    clock = new Date(clock.getTime() + 5_050);
    timeouts.at(-1)!.fn();
    expect(r.dueIds()).toEqual([id]);
    engine.stop();
    expect(engine.running).toBe(false);
  });
});
