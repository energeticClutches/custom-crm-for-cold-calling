import type { DuplicateReason } from '../constants/lead';
import type { ColumnMapping } from '../schemas/import';

/** Records as the renderer sees them. Missing text is '', missing dates are null or ''. */

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Company {
  id: number;
  name: string;
  website: string;
  industry: string;
  location: string;
  address: string;
  description: string;
  archived: boolean;
}

export interface CompanyListItem extends Company {
  activeLeads: number;
}

export interface CompanyDetail {
  company: Company;
  leads: LeadListItem[];
}

export interface LeadListItem {
  id: number;
  contactName: string;
  designation: string;
  mobileNumber: string;
  email: string;
  companyId: number | null;
  companyName: string;
  industry: string;
  leadStatus: string;
  lastContactedAt: string | null;
  nextFollowupAt: string | null;
  archived: boolean;
}

export interface Lead {
  id: number;
  contactName: string;
  designation: string;
  mobileNumber: string;
  alternativeMobile: string;
  email: string;
  linkedinUrl: string;
  leadStatus: string;
  leadSource: string;
  assignedDate: string;
  notes: string;
  lastContactedAt: string | null;
  nextFollowupAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityRecord {
  id: number;
  type: string;
  title: string;
  description: string;
  at: string;
}

export interface CallRecord {
  id: number;
  at: string;
  outcome: string;
  notes: string;
  prospectResponse: string;
  /** '' when not recorded. */
  interestLevel: string;
  nextAction: string;
  followupRequired: boolean;
}

export interface FollowupRecord {
  id: number;
  type: string;
  title: string;
  description: string;
  scheduledAt: string;
  priority: string;
  status: string;
}

export interface ReminderRecord {
  id: number;
  type: string;
  title: string;
  scheduledAt: string;
  status: string;
}

export interface MeetingRecord {
  id: number;
  title: string;
  at: string;
  platform: string;
  status: string;
}

export interface LeadDetail {
  lead: Lead;
  company: Company | null;
  /** Newest first. */
  activities: ActivityRecord[];
  calls: CallRecord[];
  followups: FollowupRecord[];
  reminders: ReminderRecord[];
  meetings: MeetingRecord[];
}

export interface LeadFilterOptions {
  statuses: string[];
  sources: string[];
  industries: string[];
}

export interface DuplicateMatch {
  leadId: number;
  contactName: string;
  companyName: string;
  designation: string;
  mobileNumber: string;
  email: string;
  archived: boolean;
  reasons: DuplicateReason[];
  /** False when only a number or email is shared: it may be a different person. */
  sameName: boolean;
}

export type SaveLeadResult = { status: 'saved'; id: number } | { status: 'duplicates'; matches: DuplicateMatch[] };

export interface StatusUpdateResult {
  updated: number;
  unchanged: number;
}

export interface ExportResult {
  filePath: string;
  count: number;
}

export interface ImportRow {
  /** Row number as shown by a spreadsheet program. */
  rowNumber: number;
  cells: string[];
}

export interface ImportSheetPreview {
  sheet: number;
  headers: string[];
  sampleRows: ImportRow[];
  rowCount: number;
  suggestedMapping: ColumnMapping;
  warnings: string[];
  /** Set when this sheet cannot be imported at all. */
  problem: string | null;
}

export interface ImportFileInfo {
  token: string;
  fileName: string;
  sheets: { name: string; rowCount: number }[];
  preview: ImportSheetPreview;
}

export type ImportRowState = 'new' | 'duplicate' | 'invalid' | 'blank';

export interface ImportRowCheck {
  rowNumber: number;
  state: ImportRowState;
  contactName: string;
  companyName: string;
  mobileNumber: string;
  email: string;
  errors: string[];
  warnings: string[];
  /** Existing leads this row appears to duplicate. */
  matches: DuplicateMatch[];
  /** Earlier rows of the same file this row appears to repeat. */
  sameAsRows: number[];
  /** Matched leads that updating from this row would not change. */
  unchangedLeadIds: number[];
}

export interface ImportAnalysis {
  rows: ImportRowCheck[];
  counts: Record<ImportRowState, number> & { total: number };
}

export type ImportOutcome = 'created' | 'updated' | 'skipped' | 'failed';

export interface ImportRowResult {
  rowNumber: number;
  outcome: ImportOutcome;
  contactName: string;
  companyName: string;
  message: string;
  warnings: string[];
  leadId: number | null;
}

export interface ImportResult {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  rows: ImportRowResult[];
}
