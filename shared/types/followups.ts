import type { FollowupView, ReminderState, ReminderTab } from '../constants/domain';

/** A reminder as lists, the notification centre and alerts show it. */
export interface ReminderItem {
  id: number;
  leadId: number | null;
  /** '' when the reminder is not about a lead. */
  contactName: string;
  companyName: string;
  leadArchived: boolean;
  followupId: number | null;
  meetingId: number | null;
  title: string;
  description: string;
  type: string;
  /** The time originally set (or last rescheduled to). */
  scheduledAt: string;
  snoozedUntil: string | null;
  /** When it alerts: the snoozed time while snoozed, otherwise the scheduled time. */
  dueAt: string;
  state: ReminderState;
  /** Became due while the app was closed and has not been handled since. */
  missed: boolean;
  /** When the app alerted (or found it missed). Null until then. */
  notifiedAt: string | null;
  /** When the alert was dismissed. Dismissing does not complete anything. */
  dismissedAt: string | null;
  completedAt: string | null;
}

export interface FollowupItem {
  id: number;
  leadId: number;
  contactName: string;
  companyName: string;
  leadArchived: boolean;
  type: string;
  title: string;
  description: string;
  scheduledAt: string;
  priority: string;
  /** Stored status: Pending, Completed or Cancelled. */
  status: string;
  /** Pending and its time has passed. */
  overdue: boolean;
  completedAt: string | null;
  /** The follow-up's reminder, if it has one (of any state). */
  reminder: ReminderItem | null;
}

export type FollowupCounts = Record<FollowupView, number>;
export type ReminderCounts = Record<ReminderTab, number>;

/** For the notification bell. */
export interface ReminderSummary {
  counts: ReminderCounts;
  /** Due and missed reminders not yet handled. */
  attention: number;
}

/** Sent from the main process when reminders alert or something about them changes. */
export type ReminderEvent =
  | { kind: 'due'; reminders: ReminderItem[] }
  | { kind: 'missed'; reminders: ReminderItem[] }
  | { kind: 'open-lead'; leadId: number }
  | { kind: 'open-reminders' }
  /** Reminders were deleted along with their leads: alerts and counts must be refreshed. */
  | { kind: 'removed' };
