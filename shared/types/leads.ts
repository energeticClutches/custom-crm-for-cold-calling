import type { DuplicateReason, ImportFieldKey } from '../constants/lead';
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

/** Which column the layout checker chose for a field, and why. */
export interface ImportFieldChoice {
  key: ImportFieldKey;
  /** 0-based column of the sheet. */
  column: number;
  /** What decided it: the heading, the cells below it, or both. */
  source: 'heading' | 'values' | 'both';
  reason: string;
}

export interface ImportSheetPreview {
  sheet: number;
  headers: string[];
  sampleRows: ImportRow[];
  rowCount: number;
  suggestedMapping: ColumnMapping;
  /** Why each field of `suggestedMapping` got its column. */
  fieldChoices: ImportFieldChoice[];
  /** For every column, how many data rows have something in it. */
  columnFilled: number[];
  /** Columns whose text is joined into the Remarks (notes), in column order; used while the Remarks column is unchanged. */
  notesColumns: number[];
  /** Row number of the headings; null when the sheet has none and every row is data. */
  headingRow: number | null;
  warnings: string[];
  /** Set when this sheet cannot be imported at all. */
  problem: string | null;
}

export interface ImportFileInfo {
  token: string;
  fileName: string;
  sheets: { name: string; rowCount: number }[];
  preview: ImportSheetPreview;
  /** Set when the sheet opened first is not the first sheet of the workbook, and why. */
  openedSheetNote: string | null;
}

export type ImportRowState = 'new' | 'duplicate' | 'invalid' | 'blank' | 'merged';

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
  /** For a merged row: the first row of the same person, which it was folded into. */
  mergedInto: number | null;
  /** For the first row of a person: later rows folded into it. */
  mergedRows: number[];
}

export interface ImportAnalysis {
  rows: ImportRowCheck[];
  counts: Record<ImportRowState, number> & { total: number };
}

export type ImportOutcome = 'created' | 'updated' | 'skipped' | 'failed' | 'merged';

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
  /** Rows folded into another row of the same file (the same person on several rows). */
  merged: number;
  /** The upload record these leads belong to. */
  batchId: number;
  rows: ImportRowResult[];
  /** The sheet of the file that was imported. */
  sheetName: string;
  /** The other sheets of the workbook, which were not imported. */
  otherSheets: string[];
}

/** One recorded upload, with how many of its leads still exist. */
export interface ImportBatch {
  id: number;
  fileName: string;
  importedAt: string;
  rowsRead: number;
  leadsCreated: number;
  rowsMerged: number;
  rowsSkipped: number;
  /** Leads that currently carry this upload's id. */
  leadCount: number;
}
