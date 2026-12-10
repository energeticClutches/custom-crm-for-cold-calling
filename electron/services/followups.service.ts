import { subMinutes } from 'date-fns';
import type { Db } from '../../database/db';
import {
  countFollowupsByView,
  findFollowupRow,
  insertFollowupRow,
  queryFollowupRows,
  refreshNextFollowup,
  setFollowupFinished,
  setFollowupScheduledAt,
  updateFollowupRow,
  type FollowupListRow,
  type FollowupRow,
} from '../../database/repositories/followups.repository';
import { insertActivity } from '../../database/repositories/history.repository';
import { findReminderForFollowup } from '../../database/repositories/reminders.repository';
import { getSetting } from '../../database/repositories/settings.repository';
import { REMINDER_TYPES, type ReminderType } from '../../shared/constants/domain';
import type {
  CreateFollowupInput,
  FollowupFields,
  FollowupListQuery,
  SnoozeInput,
} from '../../shared/schemas/followup';
import type { FollowupCounts, FollowupItem, ReminderItem } from '../../shared/types/followups';
import type { Paged } from '../../shared/types/leads';
import { isActiveReminderStatus } from '../../shared/utils/schedule';
import { AppError } from '../ipc/errors';
import { requireActiveLead } from './activities.service';
import {
  attachReminder,
  describeTime,
  dismissReminder,
  finishLinkedReminder,
  finishStandaloneReminder,
  getReminderItem,
  moveLinkedReminder,
  requireReminderRow,
  requireScheduleTime,
  rescheduleStandaloneReminder,
  snoozeReminder,
} from './reminders.service';

/**
 * Follow-ups: a task for a lead at a time, with at most one reminder. Every change keeps
 * the lead's "next follow-up" time and its timeline up to date in the same transaction.
 * Every function takes `now`, so tests and the reminder engine can use an injected clock.
 */

/** The reminder category for a follow-up type; types without one (LinkedIn) are Custom. */
export function reminderTypeFor(followupType: string): ReminderType {
  return REMINDER_TYPES.find((t) => t === followupType) ?? 'Custom';
}

/** When the reminder alerts: the follow-up time less the lead time from settings, never in the past. */
function reminderTimeFor(db: Db, scheduledAt: string, now: Date): string {
  const lead = getSetting(db, 'reminder_lead_time_minutes');
  const early = subMinutes(new Date(scheduledAt), lead);
  return (early > now ? early : new Date(scheduledAt)).toISOString();
}

function requireFollowup(db: Db, id: number): FollowupRow {
  const row = findFollowupRow(db, id);
  if (!row) throw new AppError('NOT_FOUND', 'That follow-up could not be found.');
  return row;
}

function requirePending(db: Db, id: number): FollowupRow {
  const row = requireFollowup(db, id);
  if (row.status !== 'Pending') {
    throw new AppError('CONFLICT', `This follow-up is already ${row.status.toLowerCase()}.`);
  }
  return row;
}

function assertKnownType(db: Db, type: string, current?: string): void {
  if (type !== current && !getSetting(db, 'followup_categories').includes(type)) {
    throw new AppError('VALIDATION', `"${type}" is not one of the follow-up types.`);
  }
}

function syncReminder(db: Db, id: number, leadId: number, fields: FollowupFields, scheduledAt: string, now: Date): void {
  if (fields.remind) {
    attachReminder(
      db,
      { followupId: id },
      {
        leadId,
        title: fields.title,
        description: fields.description,
        type: reminderTypeFor(fields.type),
        at: reminderTimeFor(db, scheduledAt, now),
      },
      now,
    );
  } else {
    finishLinkedReminder(db, { followupId: id }, 'Cancelled', now);
  }
}

export function createFollowup(db: Db, input: CreateFollowupInput, now: Date): { id: number } {
  return db.transaction(() => {
    requireActiveLead(db, input.leadId);
    assertKnownType(db, input.type);
    const scheduledAt = requireScheduleTime(input.scheduledAt, now);
    const stamp = now.toISOString();
    const id = insertFollowupRow(
      db,
      input.leadId,
      {
        followup_type: input.type,
        title: input.title,
        description: input.description || null,
        scheduled_at: scheduledAt,
        priority: input.priority,
      },
      stamp,
    );
    syncReminder(db, id, input.leadId, input, scheduledAt, now);
    refreshNextFollowup(db, input.leadId);
    insertActivity(db, {
      leadId: input.leadId,
      type: 'Follow-up',
      title: `Follow-up scheduled: ${input.title}`,
      description: [`${input.type}, ${input.priority} priority, for ${describeTime(db, scheduledAt)}`, input.description]
        .filter(Boolean)
        .join('\n'),
      at: stamp,
      related: { entity: 'followup', id },
    });
    return { id };
  })();
}

/** Edits a pending follow-up. Its reminder is updated in place, never duplicated. */
export function updateFollowup(db: Db, id: number, fields: FollowupFields, now: Date): { id: number } {
  return db.transaction(() => {
    const row = requirePending(db, id);
    requireActiveLead(db, row.lead_id);
    assertKnownType(db, fields.type, row.followup_type);
    const moved = new Date(fields.scheduledAt).toISOString() !== row.scheduled_at;
    // An overdue follow-up can still be edited as long as its time is left alone.
    const scheduledAt = moved ? requireScheduleTime(fields.scheduledAt, now) : row.scheduled_at;
    updateFollowupRow(
      db,
      id,
      {
        followup_type: fields.type,
        title: fields.title,
        description: fields.description || null,
        scheduled_at: scheduledAt,
        priority: fields.priority,
      },
      now.toISOString(),
    );
    syncReminder(db, id, row.lead_id, fields, scheduledAt, now);
    refreshNextFollowup(db, row.lead_id);
    insertActivity(db, {
      leadId: row.lead_id,
      type: 'Follow-up',
      title: `Follow-up updated: ${fields.title}`,
      description: moved ? `Moved from ${describeTime(db, row.scheduled_at)} to ${describeTime(db, scheduledAt)}` : undefined,
      at: now.toISOString(),
      related: { entity: 'followup', id },
    });
    return { id };
  })();
}

/** Moves a pending follow-up; its reminder moves with it and the old time no longer alerts. */
export function rescheduleFollowup(db: Db, id: number, atInput: string, now: Date): { id: number } {
  return db.transaction(() => {
    const row = requirePending(db, id);
    requireActiveLead(db, row.lead_id);
    const at = requireScheduleTime(atInput, now);
    setFollowupScheduledAt(db, id, at, now.toISOString());
    moveLinkedReminder(db, { followupId: id }, reminderTimeFor(db, at, now), now);
    refreshNextFollowup(db, row.lead_id);
    insertActivity(db, {
      leadId: row.lead_id,
      type: 'Follow-up',
      title: `Follow-up rescheduled: ${row.title}`,
      description: `From ${describeTime(db, row.scheduled_at)} to ${describeTime(db, at)}`,
      at: now.toISOString(),
      related: { entity: 'followup', id },
    });
    return { id };
  })();
}

/** Completes or cancels a pending follow-up and its reminder. Neither alerts again. */
export function finishFollowup(db: Db, id: number, status: 'Completed' | 'Cancelled', now: Date): { id: number } {
  return db.transaction(() => {
    const row = requirePending(db, id);
    const stamp = now.toISOString();
    setFollowupFinished(db, id, status, stamp);
    finishLinkedReminder(db, { followupId: id }, status, now);
    refreshNextFollowup(db, row.lead_id);
    insertActivity(db, {
      leadId: row.lead_id,
      type: 'Follow-up',
      title: `Follow-up ${status.toLowerCase()}: ${row.title}`,
      at: stamp,
      related: { entity: 'followup', id },
    });
    return { id };
  })();
}

/** Snoozes the follow-up's reminder. The follow-up keeps its scheduled time. */
export function snoozeFollowup(db: Db, input: SnoozeInput, now: Date): ReminderItem {
  return db.transaction(() => {
    requirePending(db, input.id);
    const reminder = findReminderForFollowup(db, input.id);
    if (!reminder || !isActiveReminderStatus(reminder.status)) {
      throw new AppError('CONFLICT', 'This follow-up has no active reminder to snooze. Reschedule it instead.');
    }
    return snoozeReminder(db, { ...input, id: reminder.id }, now);
  })();
}

/*
 * Reminder actions from the notification centre. A follow-up's reminder stands for the
 * follow-up: completing it completes the follow-up, rescheduling it moves the follow-up.
 */

export function completeReminderTask(db: Db, id: number, now: Date): ReminderItem {
  return db.transaction(() => {
    const row = requireReminderRow(db, id);
    if (row.followup_id !== null && isActiveReminderStatus(row.status)) {
      const followup = requireFollowup(db, row.followup_id);
      if (followup.status === 'Pending') {
        finishFollowup(db, followup.id, 'Completed', now);
        return getReminderItem(db, id, now);
      }
    }
    return finishStandaloneReminder(db, id, 'Completed', now);
  })();
}

export function rescheduleReminderTask(db: Db, id: number, at: string, now: Date): ReminderItem {
  return db.transaction(() => {
    const row = requireReminderRow(db, id);
    if (row.followup_id !== null && isActiveReminderStatus(row.status)) {
      const followup = requireFollowup(db, row.followup_id);
      if (followup.status === 'Pending') {
        rescheduleFollowup(db, followup.id, at, now);
        return getReminderItem(db, id, now);
      }
    }
    return rescheduleStandaloneReminder(db, id, at, now);
  })();
}

/** Turns a reminder off. A follow-up it belongs to stays open. */
export function cancelReminderTask(db: Db, id: number, now: Date): ReminderItem {
  return finishStandaloneReminder(db, id, 'Cancelled', now);
}

export { dismissReminder };

function toFollowupItem(db: Db, row: FollowupListRow, now: Date): FollowupItem {
  return {
    id: row.id,
    leadId: row.lead_id,
    contactName: row.contact_name,
    companyName: row.company_name ?? '',
    leadArchived: row.lead_archived_at !== null,
    type: row.followup_type,
    title: row.title,
    description: row.description ?? '',
    scheduledAt: row.scheduled_at,
    priority: row.priority,
    status: row.status,
    overdue: row.status === 'Pending' && new Date(row.scheduled_at) < now,
    completedAt: row.completed_at,
    reminder: row.reminder_id === null ? null : getReminderItem(db, row.reminder_id, now),
  };
}

export function listFollowups(
  db: Db,
  query: FollowupListQuery,
  now: Date,
): Paged<FollowupItem> & { counts: FollowupCounts } {
  const filters = { leadId: query.leadId, search: query.search, type: query.type, priority: query.priority };
  const counts = countFollowupsByView(db, filters, now);
  const total = counts[query.view];
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const { rows } = queryFollowupRows(db, { ...filters, view: query.view }, now, {
    limit: query.pageSize,
    offset: (page - 1) * query.pageSize,
  });
  return { items: rows.map((r) => toFollowupItem(db, r, now)), total, page, pageSize: query.pageSize, counts };
}

/** Choices for the type filter: configured categories plus any already used. */
export function followupTypeOptions(db: Db): string[] {
  const used = (db.prepare('SELECT DISTINCT followup_type AS t FROM followups ORDER BY t').all() as { t: string }[]).map(
    (r) => r.t,
  );
  return [...new Set([...getSetting(db, 'followup_categories'), ...used])];
}
