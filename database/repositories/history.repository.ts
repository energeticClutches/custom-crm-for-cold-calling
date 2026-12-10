import type { ActivityType } from '../../shared/constants/domain';
import type {
  ActivityRecord,
  CallRecord,
  FollowupRecord,
  MeetingRecord,
  ReminderRecord,
} from '../../shared/types/leads';
import { nowIso, type Db } from '../db';

/** Adds one entry to a lead's append-only timeline. */
export function insertActivity(
  db: Db,
  activity: { leadId: number; type: ActivityType; title: string; description?: string },
): void {
  const now = nowIso();
  db.prepare(
    `INSERT INTO activities (lead_id, activity_type, activity_title, activity_description, activity_datetime, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(activity.leadId, activity.type, activity.title, activity.description ?? null, now, now);
}

/** Read-only history shown on the lead profile. Newest first. */
export function activitiesForLead(db: Db, leadId: number): ActivityRecord[] {
  return db
    .prepare(
      `SELECT id, activity_type AS type, activity_title AS title, COALESCE(activity_description, '') AS description,
              activity_datetime AS at
       FROM activities WHERE lead_id = ? ORDER BY activity_datetime DESC, id DESC`,
    )
    .all(leadId) as ActivityRecord[];
}

export function callsForLead(db: Db, leadId: number): CallRecord[] {
  return db
    .prepare(
      `SELECT id, call_datetime AS at, call_outcome AS outcome, COALESCE(call_notes, '') AS notes,
              COALESCE(prospect_response, '') AS prospectResponse, COALESCE(next_action, '') AS nextAction
       FROM call_logs WHERE lead_id = ? ORDER BY call_datetime DESC, id DESC`,
    )
    .all(leadId) as CallRecord[];
}

export function followupsForLead(db: Db, leadId: number): FollowupRecord[] {
  return db
    .prepare(
      `SELECT id, followup_type AS type, title, COALESCE(description, '') AS description,
              scheduled_at AS scheduledAt, priority, status
       FROM followups WHERE lead_id = ? ORDER BY scheduled_at DESC, id DESC`,
    )
    .all(leadId) as FollowupRecord[];
}

export function remindersForLead(db: Db, leadId: number): ReminderRecord[] {
  return db
    .prepare(
      `SELECT id, reminder_type AS type, title, scheduled_at AS scheduledAt, status
       FROM reminders WHERE lead_id = ? ORDER BY scheduled_at DESC, id DESC`,
    )
    .all(leadId) as ReminderRecord[];
}

export function meetingsForLead(db: Db, leadId: number): MeetingRecord[] {
  return db
    .prepare(
      `SELECT id, meeting_title AS title, meeting_datetime AS at, COALESCE(meeting_platform, '') AS platform,
              meeting_status AS status
       FROM meetings WHERE lead_id = ? ORDER BY meeting_datetime DESC, id DESC`,
    )
    .all(leadId) as MeetingRecord[];
}
