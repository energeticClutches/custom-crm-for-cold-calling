import type { MeetingReminderChoice, MeetingStatus, MeetingView } from '../constants/domain';
import type { ReminderItem } from './followups';

export interface MeetingItem {
  id: number;
  leadId: number;
  contactName: string;
  companyName: string;
  leadArchived: boolean;
  title: string;
  at: string;
  platform: string;
  link: string;
  purpose: string;
  notes: string;
  status: MeetingStatus;
  /** Still open although its time has passed: the outcome has not been recorded. */
  awaitingOutcome: boolean;
  /** The active reminder, if any. */
  reminder: ReminderItem | null;
  /** What the form shows for the reminder. */
  reminderChoice: MeetingReminderChoice;
}

export type MeetingCounts = Record<MeetingView, number>;
