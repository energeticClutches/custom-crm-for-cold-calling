import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../database/db';
import { createLead, getLeadDetail, setLeadArchived } from '../../electron/services/leads.service';
import {
  createMeeting,
  finishMeeting,
  listMeetings,
  rescheduleMeeting,
  updateMeeting,
} from '../../electron/services/meetings.service';
import {
  deliverDueReminders,
  listReminders,
  snoozeReminder,
} from '../../electron/services/reminders.service';
import type { CreateMeetingInput, MeetingListQuery } from '../../shared/schemas/meeting';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let db: Db;
let leadId: number;

/** 10 December 2026, 10:00 local time. */
const NOW = new Date(2026, 11, 10, 10, 0);
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();
const DAY = 24 * 60;

function input(overrides: Partial<CreateMeetingInput> = {}): CreateMeetingInput {
  return {
    leadId,
    title: 'Product walkthrough',
    at: iso(DAY),
    platform: 'Google Meet',
    link: 'https://meet.example.com/abc',
    purpose: 'Show the product',
    notes: '',
    status: 'Scheduled',
    reminder: '30',
    ...overrides,
  };
}

function fields(overrides: Partial<CreateMeetingInput> = {}) {
  const { leadId: _lead, ...rest } = input(overrides);
  return rest;
}

const list = (query: Partial<MeetingListQuery> = {}, now = NOW) =>
  listMeetings(db, { view: 'all', leadId: null, search: '', status: '', page: 1, pageSize: 25, ...query }, now);
const only = (now = NOW) => list({}, now).items[0]!;
const reminders = () =>
  listReminders(db, { tab: 'all', leadId: null, search: '', type: '', page: 1, pageSize: 25 }, NOW).items;

beforeEach(() => {
  t = createTestDatabase();
  db = t.db;
  const saved = createLead(db, leadInput({ company: { name: 'Example Industries' } }), { allowDuplicate: false });
  if (saved.status !== 'saved') throw new Error('lead not saved');
  leadId = saved.id;
});
afterEach(() => t.cleanup());

describe('meetings', () => {
  it('saves a meeting linked to the lead, with one reminder before it and a timeline entry', () => {
    createMeeting(db, input(), NOW);
    expect(only()).toMatchObject({
      leadId,
      contactName: 'Asha Verma',
      companyName: 'Example Industries',
      title: 'Product walkthrough',
      status: 'Scheduled',
      reminderChoice: '30',
      awaitingOutcome: false,
    });
    expect(reminders()).toHaveLength(1);
    expect(reminders()[0]).toMatchObject({ type: 'Meeting', meetingId: only().id, leadId, scheduledAt: iso(DAY - 30) });
    const detail = getLeadDetail(db, leadId);
    expect(detail.meetings.map((m) => m.title)).toEqual(['Product walkthrough']);
    expect(detail.activities.some((a) => a.type === 'Meeting' && a.title === 'Meeting added: Product walkthrough')).toBe(true);
  });

  it('alerts once through the existing reminder service', () => {
    createMeeting(db, input(), NOW);
    expect(deliverDueReminders(db, at(DAY - 31))).toEqual([]);
    expect(deliverDueReminders(db, at(DAY - 30))).toHaveLength(1);
    expect(deliverDueReminders(db, at(DAY - 29))).toEqual([]);
  });

  it('moves the same reminder when rescheduled and marks the meeting Rescheduled', () => {
    const { id } = createMeeting(db, input(), NOW);
    rescheduleMeeting(db, id, iso(2 * DAY), NOW);
    expect(only()).toMatchObject({ status: 'Rescheduled', at: iso(2 * DAY), reminderChoice: '30' });
    expect(reminders()).toHaveLength(1);
    expect(reminders()[0]!.scheduledAt).toBe(iso(2 * DAY - 30));
    expect(deliverDueReminders(db, at(DAY))).toEqual([]);
  });

  it('keeps one reminder through edits, and does not alert again when only the notes change', () => {
    const { id } = createMeeting(db, input(), NOW);
    deliverDueReminders(db, at(DAY - 30));
    updateMeeting(db, id, fields({ notes: 'Bring pricing' }), at(DAY - 20));
    expect(deliverDueReminders(db, at(DAY - 19))).toEqual([]);
    expect(only(at(DAY - 20)).notes).toBe('Bring pricing');

    updateMeeting(db, id, fields({ reminder: '10' }), at(DAY - 20));
    expect(reminders()).toHaveLength(1);
    expect(deliverDueReminders(db, at(DAY - 10))).toHaveLength(1);

    updateMeeting(db, id, fields({ reminder: 'none' }), at(DAY - 5));
    expect(reminders()[0]!.state).toBe('Cancelled');
    expect(only().reminder).toBeNull();
  });

  it('keeps a reminder time the user chose themselves', () => {
    const { id } = createMeeting(db, input(), NOW);
    const reminder = reminders()[0]!;
    // Snoozing keeps the original time, so the meeting still reads "30 minutes before".
    snoozeReminder(db, { id: reminder.id, option: '10m' }, at(DAY - 30));
    updateMeeting(db, id, fields({ title: 'Renamed' }), at(DAY - 25));
    expect(reminders()[0]).toMatchObject({ state: 'Snoozed', title: 'Meeting: Renamed' });
  });

  it('falls back to the meeting time when "before" has already passed', () => {
    createMeeting(db, input({ at: iso(20), reminder: '60' }), NOW);
    expect(reminders()[0]!.scheduledAt).toBe(iso(20));
  });

  it.each(['Completed', 'Cancelled', 'No Show'] as const)('stops the reminder when marked %s', (status) => {
    const { id } = createMeeting(db, input(), NOW);
    finishMeeting(db, id, status, at(DAY + 60));
    expect(only().status).toBe(status);
    expect(deliverDueReminders(db, at(DAY + 61))).toEqual([]);
    expect(getLeadDetail(db, leadId).lead.lastContactedAt).toBe(status === 'Completed' ? iso(DAY) : null);
    expect(() => finishMeeting(db, id, 'Cancelled', at(DAY + 62))).toThrow('already marked');
  });

  it('does not let a future meeting be completed, or be scheduled in the past', () => {
    const { id } = createMeeting(db, input(), NOW);
    expect(() => finishMeeting(db, id, 'Completed', NOW)).toThrow('has not happened yet');
    expect(() => createMeeting(db, input({ at: iso(-60) }), NOW)).toThrow('future');
    expect(() => rescheduleMeeting(db, id, iso(-60), NOW)).toThrow('future');
    expect(list().total).toBe(1);
  });

  it('records a meeting that already happened, without a reminder', () => {
    createMeeting(db, input({ at: iso(-DAY), status: 'Completed' }), NOW);
    expect(only()).toMatchObject({ status: 'Completed', reminder: null });
    expect(reminders()).toEqual([]);
  });

  it('can be reopened from Cancelled with its reminder brought back', () => {
    const { id } = createMeeting(db, input(), NOW);
    finishMeeting(db, id, 'Cancelled', NOW);
    updateMeeting(db, id, fields(), NOW);
    expect(only()).toMatchObject({ status: 'Scheduled', reminderChoice: '30' });
    expect(reminders()).toHaveLength(1);
  });

  it('lists upcoming, awaiting outcome and closed meetings, with search and counts', () => {
    createMeeting(db, input({ title: 'Later', at: iso(3 * DAY) }), NOW);
    createMeeting(db, input({ title: 'Soon', at: iso(60) }), NOW);
    createMeeting(db, input({ title: 'Held', at: iso(-DAY), status: 'Completed', reminder: 'none' }), NOW);

    expect(list({ view: 'upcoming' }).items.map((m) => m.title)).toEqual(['Soon', 'Later']);
    expect(list({ view: 'awaiting' }, at(120)).items.map((m) => m.title)).toEqual(['Soon']);
    expect(list({ view: 'closed' }).items.map((m) => m.title)).toEqual(['Held']);
    expect(list().counts).toEqual({ upcoming: 2, awaiting: 0, closed: 1, all: 3 });
    expect(list({ search: 'lat' }).items.map((m) => m.title)).toEqual(['Later']);
    expect(list({ search: 'example indus' }).total).toBe(3);
    expect(list({ status: 'Completed' }).total).toBe(1);
  });

  it('refuses changes for an archived lead but still lets the outcome be recorded', () => {
    const { id } = createMeeting(db, input(), NOW);
    setLeadArchived(db, leadId, true);
    expect(() => createMeeting(db, input(), NOW)).toThrow('archived');
    expect(() => updateMeeting(db, id, fields(), NOW)).toThrow('archived');
    expect(() => rescheduleMeeting(db, id, iso(2 * DAY), NOW)).toThrow('archived');
    finishMeeting(db, id, 'Cancelled', NOW);
    expect(only().status).toBe('Cancelled');
  });
});
