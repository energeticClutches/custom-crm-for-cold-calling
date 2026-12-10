/** Added by the independent test of Phases 5-6: specified reminder behaviour the builder's tests did not cover. */
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase, type Db } from '../../database';
import {
  cancelReminderTask,
  completeReminderTask,
  createFollowup,
  listFollowups,
  rescheduleReminderTask,
  updateFollowup,
} from '../../electron/services/followups.service';
import { createLead, getLeadDetail } from '../../electron/services/leads.service';
import { createReminderEngine } from '../../electron/services/reminder-engine';
import { createReminder, listReminders, snoozeReminder } from '../../electron/services/reminders.service';
import type { FollowupFields, ReminderListQuery } from '../../shared/schemas/followup';
import type { ReminderItem } from '../../shared/types/followups';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let db: Db;
let leadId: number;
let clock: Date;

/** 10 December 2026, 10:00 local time. */
const START = new Date(2026, 11, 10, 10, 0);
const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);

function openApp() {
  const due: ReminderItem[] = [];
  const missed: ReminderItem[] = [];
  const engine = createReminderEngine({
    db,
    notifier: { due: (r) => due.push(...r), missed: (r) => missed.push(...r) },
    now: () => clock,
    timers: { setInterval: () => 1, clearInterval: () => undefined },
  });
  engine.start();
  return { engine, due, missed };
}

function restart(): void {
  db.close();
  db = initializeDatabase(t.file, { backupDir: path.join(t.dir, 'backups') }).db;
}

const fields = (title: string, minutes: number): FollowupFields => ({
  type: 'Call',
  title,
  description: '',
  scheduledAt: at(minutes).toISOString(),
  priority: 'Medium',
  remind: true,
});
const followup = (title: string, minutes: number) => createFollowup(db, { leadId, ...fields(title, minutes) }, clock).id;
const reminder = (minutes: number) =>
  createReminder(db, { leadId, type: 'Call', title: 'Ring back', description: '', at: at(minutes).toISOString() }, clock).id;
const reminderOf = (followupId: number) =>
  (db.prepare('SELECT id FROM reminders WHERE followup_id = ?').get(followupId) as { id: number }).id;
const tab = (name: ReminderListQuery['tab']) =>
  listReminders(db, { tab: name, leadId: null, search: '', type: '', page: 1, pageSize: 100 }, clock).items;
const nextFollowup = () => getLeadDetail(db, leadId).lead.nextFollowupAt;

beforeEach(() => {
  t = createTestDatabase();
  db = t.db;
  clock = START;
  const saved = createLead(db, leadInput({ contactName: 'Test Contact' }), { allowDuplicate: true });
  if (saved.status !== 'saved') throw new Error('lead not saved');
  leadId = saved.id;
});
afterEach(() => {
  if (db.open) db.close();
  t.cleanup();
});

describe('restarting with reminders in different states', () => {
  it('keeps an alerted but unhandled reminder in Due, without alerting again or calling it missed', () => {
    const first = openApp();
    const id = reminder(30);
    clock = at(31);
    first.engine.tick();
    expect(first.due.map((r) => r.id)).toEqual([id]);
    first.engine.stop();
    restart();
    clock = at(90);
    const second = openApp();
    expect(second.due).toEqual([]);
    expect(second.missed).toEqual([]);
    expect(tab('due').map((r) => r.id)).toEqual([id]);
    expect(tab('missed')).toEqual([]);
  });

  it('shows a snooze that ran out while closed as missed, keeping the original time', () => {
    const first = openApp();
    const id = reminder(30);
    clock = at(30);
    snoozeReminder(db, { id, until: at(45).toISOString() }, clock);
    first.engine.stop();
    restart();
    clock = at(120);
    const second = openApp();
    expect(second.missed.map((r) => r.id)).toEqual([id]);
    expect(tab('missed')[0]).toMatchObject({ scheduledAt: at(30).toISOString(), snoozedUntil: at(45).toISOString() });
  });

  it('lets a missed reminder be snoozed, then alerts once at the new time', () => {
    const id = reminder(30);
    restart();
    clock = at(120);
    const app = openApp();
    snoozeReminder(db, { id, option: '10m' }, clock);
    expect(tab('missed')).toEqual([]);
    clock = at(131);
    app.engine.tick();
    app.engine.tick();
    expect(app.due.map((r) => r.id)).toEqual([id]);
  });
});

describe('acting on a follow-up through its reminder', () => {
  it('keeps the lead next follow-up right when completed or rescheduled from the reminder', () => {
    const soon = followup('Soon', 60);
    const later = followup('Later', 120);
    expect(nextFollowup()).toBe(at(60).toISOString());

    rescheduleReminderTask(db, reminderOf(soon), at(300).toISOString(), clock);
    expect(nextFollowup()).toBe(at(120).toISOString());

    completeReminderTask(db, reminderOf(later), clock);
    expect(nextFollowup()).toBe(at(300).toISOString());

    completeReminderTask(db, reminderOf(soon), clock);
    expect(nextFollowup()).toBeNull();
  });

  it('cancelling only the reminder leaves the follow-up open and silent', () => {
    const app = openApp();
    const id = followup('Quiet', 60);
    cancelReminderTask(db, reminderOf(id), clock);
    clock = at(90);
    app.engine.tick();
    expect(app.due).toEqual([]);
    expect(nextFollowup()).toBe(at(60).toISOString());
    const overdue = listFollowups(db, { view: 'overdue', leadId, search: '', type: '', priority: '', page: 1, pageSize: 25 }, clock);
    expect(overdue.items.map((f) => f.id)).toEqual([id]);
  });

  it('editing a snoozed follow-up without moving it keeps the snooze', () => {
    const app = openApp();
    const id = followup('Snoozed', 60);
    clock = at(60);
    snoozeReminder(db, { id: reminderOf(id), until: at(200).toISOString() }, clock);
    updateFollowup(db, id, fields('Renamed', 60), clock);
    clock = at(90);
    app.engine.tick();
    expect(app.due).toEqual([]);
    clock = at(201);
    app.engine.tick();
    expect(app.due.map((r) => r.title)).toEqual(['Renamed']);
  });
});
