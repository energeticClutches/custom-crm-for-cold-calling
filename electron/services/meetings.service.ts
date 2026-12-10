import { differenceInMilliseconds, subMinutes } from 'date-fns';
import type { Db } from '../../database/db';
import { insertActivity } from '../../database/repositories/history.repository';
import { markLeadContacted } from '../../database/repositories/leads.repository';
import {
  countMeetingsByView,
  findMeetingRow,
  insertMeetingRow,
  queryMeetingRows,
  setMeetingStatus,
  setMeetingTime,
  updateMeetingRow,
  type MeetingListRow,
  type MeetingRow,
  type MeetingValues,
} from '../../database/repositories/meetings.repository';
import { findReminderForMeeting } from '../../database/repositories/reminders.repository';
import {
  MEETING_REMINDER_CHOICES,
  OPEN_MEETING_STATUSES,
  type MeetingOutcome,
  type MeetingReminderChoice,
  type MeetingStatus,
} from '../../shared/constants/domain';
import type { CreateMeetingInput, MeetingFields, MeetingListQuery } from '../../shared/schemas/meeting';
import type { Paged } from '../../shared/types/leads';
import type { MeetingCounts, MeetingItem } from '../../shared/types/meetings';
import { isActiveReminderStatus } from '../../shared/utils/schedule';
import { AppError } from '../ipc/errors';
import { requireActiveLead } from './activities.service';
import {
  attachReminder,
  describeTime,
  finishLinkedReminder,
  getReminderItem,
  moveLinkedReminder,
  requireScheduleTime,
} from './reminders.service';

/**
 * Meetings with a lead, each with at most one reminder. Every change writes the lead's
 * timeline in the same transaction. Every function takes `now`, so tests can use an
 * injected clock.
 */

/** Allows for a computer clock that was adjusted while the form was open. */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

const isOpen = (status: MeetingStatus) => (OPEN_MEETING_STATUSES as readonly string[]).includes(status);

/** A new time for an open meeting must be in the future; a held or missed meeting cannot be. */
function checkTime(status: MeetingStatus, iso: string, now: Date, mustBeNew: boolean): string {
  if (isOpen(status)) return mustBeNew ? requireScheduleTime(iso, now) : new Date(iso).toISOString();
  const time = new Date(iso);
  if (status !== 'Cancelled' && time.getTime() > now.getTime() + CLOCK_SLACK_MS) {
    throw new AppError(
      'VALIDATION',
      `This meeting has not happened yet, so it cannot be marked "${status}". If it took place early, change its time.`,
    );
  }
  return time.toISOString();
}

function requireMeeting(db: Db, id: number): MeetingRow {
  const row = findMeetingRow(db, id);
  if (!row) throw new AppError('NOT_FOUND', 'That meeting could not be found.');
  return row;
}

function requireOpen(db: Db, id: number): MeetingRow {
  const row = requireMeeting(db, id);
  if (!isOpen(row.meeting_status)) {
    throw new AppError('CONFLICT', `This meeting is already marked "${row.meeting_status}".`);
  }
  return row;
}

function toValues(fields: MeetingFields, at: string, status: MeetingStatus): MeetingValues {
  return {
    meeting_title: fields.title,
    meeting_datetime: at,
    meeting_platform: fields.platform || null,
    meeting_link: fields.link || null,
    meeting_purpose: fields.purpose || null,
    meeting_notes: fields.notes || null,
    meeting_status: status,
  };
}

/** How long before the meeting a reminder is set, in whole minutes. */
const minutesBefore = (meetingAt: string, reminderAt: string) =>
  Math.round(differenceInMilliseconds(new Date(meetingAt), new Date(reminderAt)) / 60_000);

/** Brings the meeting's one reminder in line with the form. `previousAt` is the time before an edit. */
function syncReminder(
  db: Db,
  meeting: { id: number; leadId: number; at: string; status: MeetingStatus; previousAt: string | null },
  fields: MeetingFields,
  now: Date,
): void {
  const link = { meetingId: meeting.id };
  const { at, status, previousAt } = meeting;
  if (!isOpen(status)) {
    finishLinkedReminder(db, link, status === 'Completed' ? 'Completed' : 'Cancelled', now);
    return;
  }
  if (fields.reminder === 'none') {
    finishLinkedReminder(db, link, 'Cancelled', now);
    return;
  }
  const existing = findReminderForMeeting(db, meeting.id);
  const active = existing && isActiveReminderStatus(existing.status) ? existing : null;
  const moved = previousAt !== null && previousAt !== at;
  /** A reminder time that would already have passed falls back to the meeting time. */
  const notPast = (time: Date) => (time > now ? time.toISOString() : at);

  let reminderAt: string;
  if (fields.reminder === 'keep') {
    if (!active) return;
    const shift = moved ? differenceInMilliseconds(new Date(at), new Date(previousAt)) : 0;
    reminderAt = moved ? notPast(new Date(new Date(active.scheduled_at).getTime() + shift)) : active.scheduled_at;
  } else {
    const minutes = Number(fields.reminder);
    // Left alone, it keeps its time, so editing the notes does not make it alert again.
    if (active && !moved && minutesBefore(at, active.scheduled_at) === minutes) {
      reminderAt = active.scheduled_at;
    } else {
      if (new Date(at) <= now) {
        throw new AppError('VALIDATION', 'The meeting time has passed, so choose "No reminder".');
      }
      reminderAt = notPast(subMinutes(new Date(at), minutes));
    }
  }
  attachReminder(
    db,
    link,
    {
      leadId: meeting.leadId,
      title: `Meeting: ${fields.title}`.slice(0, 200),
      description: [`Meeting on ${describeTime(db, at)}`, fields.platform].filter(Boolean).join(', '),
      type: 'Meeting',
      at: reminderAt,
    },
    now,
  );
}

function timeline(db: Db, leadId: number, id: number, title: string, description: string | undefined, now: Date): void {
  insertActivity(db, {
    leadId,
    type: 'Meeting',
    title,
    description,
    at: now.toISOString(),
    related: { entity: 'meeting', id },
  });
}

export function createMeeting(db: Db, input: CreateMeetingInput, now: Date): { id: number } {
  return db.transaction(() => {
    requireActiveLead(db, input.leadId);
    const at = checkTime(input.status, input.at, now, true);
    const id = insertMeetingRow(db, input.leadId, toValues(input, at, input.status), now.toISOString());
    syncReminder(db, { id, leadId: input.leadId, at, status: input.status, previousAt: null }, input, now);
    if (input.status === 'Completed') markLeadContacted(db, input.leadId, at);
    const summary = [`${input.status}, ${describeTime(db, at)}`, input.platform, input.purpose].filter(Boolean);
    timeline(db, input.leadId, id, `Meeting added: ${input.title}`, summary.join('\n'), now);
    return { id };
  })();
}

/** Edits a meeting, including its status. Its reminder is updated in place, never duplicated. */
export function updateMeeting(db: Db, id: number, fields: MeetingFields, now: Date): { id: number } {
  return db.transaction(() => {
    const row = requireMeeting(db, id);
    requireActiveLead(db, row.lead_id);
    const moved = new Date(fields.at).toISOString() !== row.meeting_datetime;
    const reopened = isOpen(fields.status) && !isOpen(row.meeting_status);
    // Moving a scheduled meeting makes it "Rescheduled" without the user having to say so.
    const status: MeetingStatus =
      moved && fields.status === 'Scheduled' && row.meeting_status === 'Scheduled' ? 'Rescheduled' : fields.status;
    const at = checkTime(status, fields.at, now, moved || reopened);
    updateMeetingRow(db, id, toValues(fields, at, status), now.toISOString());
    syncReminder(db, { id, leadId: row.lead_id, at, status, previousAt: row.meeting_datetime }, fields, now);
    if (status === 'Completed' && row.meeting_status !== 'Completed') markLeadContacted(db, row.lead_id, at);
    const changes = [
      status !== row.meeting_status && `Status: ${row.meeting_status} to ${status}`,
      moved && `Moved from ${describeTime(db, row.meeting_datetime)} to ${describeTime(db, at)}`,
    ].filter(Boolean);
    timeline(db, row.lead_id, id, `Meeting updated: ${fields.title}`, changes.join('\n') || undefined, now);
    return { id };
  })();
}

/** Moves an open meeting. Its reminder moves by the same amount and the old time no longer alerts. */
export function rescheduleMeeting(db: Db, id: number, atInput: string, now: Date): { id: number } {
  return db.transaction(() => {
    const row = requireOpen(db, id);
    requireActiveLead(db, row.lead_id);
    const at = requireScheduleTime(atInput, now);
    setMeetingTime(db, id, at, 'Rescheduled', now.toISOString());
    const reminder = findReminderForMeeting(db, id);
    if (reminder && isActiveReminderStatus(reminder.status)) {
      const early = subMinutes(new Date(at), minutesBefore(row.meeting_datetime, reminder.scheduled_at));
      moveLinkedReminder(db, { meetingId: id }, early > now ? early.toISOString() : at, now);
    }
    const detail = `From ${describeTime(db, row.meeting_datetime)} to ${describeTime(db, at)}`;
    timeline(db, row.lead_id, id, `Meeting rescheduled: ${row.meeting_title}`, detail, now);
    return { id };
  })();
}

/** Records the outcome of an open meeting. Its reminder will not alert again. */
export function finishMeeting(db: Db, id: number, status: MeetingOutcome, now: Date): { id: number } {
  return db.transaction(() => {
    const row = requireOpen(db, id);
    checkTime(status, row.meeting_datetime, now, false);
    setMeetingStatus(db, id, status, now.toISOString());
    finishLinkedReminder(db, { meetingId: id }, status === 'Completed' ? 'Completed' : 'Cancelled', now);
    if (status === 'Completed') markLeadContacted(db, row.lead_id, row.meeting_datetime);
    const what = status === 'No Show' ? 'marked no show' : status.toLowerCase();
    timeline(db, row.lead_id, id, `Meeting ${what}: ${row.meeting_title}`, undefined, now);
    return { id };
  })();
}

function toMeetingItem(db: Db, row: MeetingListRow, now: Date): MeetingItem {
  const found = findReminderForMeeting(db, row.id);
  const reminder = found && isActiveReminderStatus(found.status) ? getReminderItem(db, found.id, now) : null;
  let reminderChoice: MeetingReminderChoice = 'none';
  if (reminder) {
    const minutes = String(minutesBefore(row.meeting_datetime, reminder.scheduledAt));
    reminderChoice = MEETING_REMINDER_CHOICES.find((c) => c === minutes) ?? 'keep';
  }
  return {
    id: row.id,
    leadId: row.lead_id,
    contactName: row.contact_name,
    companyName: row.company_name ?? '',
    leadArchived: row.lead_archived_at !== null,
    title: row.meeting_title,
    at: row.meeting_datetime,
    platform: row.meeting_platform ?? '',
    link: row.meeting_link ?? '',
    purpose: row.meeting_purpose ?? '',
    notes: row.meeting_notes ?? '',
    status: row.meeting_status,
    awaitingOutcome: isOpen(row.meeting_status) && new Date(row.meeting_datetime) < now,
    reminder,
    reminderChoice,
  };
}

export function listMeetings(db: Db, query: MeetingListQuery, now: Date): Paged<MeetingItem> & { counts: MeetingCounts } {
  const filters = { leadId: query.leadId, search: query.search, status: query.status };
  const stamp = now.toISOString();
  const counts = countMeetingsByView(db, filters, stamp);
  const total = counts[query.view];
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const rows = queryMeetingRows(db, { ...filters, view: query.view }, stamp, {
    limit: query.pageSize,
    offset: (page - 1) * query.pageSize,
  });
  return { items: rows.map((r) => toMeetingItem(db, r, now)), total, page, pageSize: query.pageSize, counts };
}
