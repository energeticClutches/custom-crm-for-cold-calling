import type { CallListQuery, LogCallInput, RecordActivityInput } from '../schemas/activity';
import type {
  CreateFollowupInput,
  FollowupListQuery,
  ReminderInput,
  ReminderListQuery,
  RescheduleInput,
  SnoozeInput,
  UpdateFollowupInput,
} from '../schemas/followup';
import type { LeadIdsInput, UploadRefInput } from '../schemas/deletion';
import type { ColumnMapping, ImportRunInput } from '../schemas/import';
import type {
  CompanyInput,
  CompanyListQuery,
  ExportLeadsInput,
  LeadInput,
  LeadListQuery,
} from '../schemas/lead';
import type { CreateMeetingInput, MeetingListQuery, MeetingOutcomeInput, UpdateMeetingInput } from '../schemas/meeting';
import type { PageError } from '../schemas/ipc';
import type { ListRenameInput, ListValueInput, Settings, UpdateSettingInput } from '../schemas/settings';
import type { DeletionCounts, DeletionResult, ResetCounts } from './deletion';
import type { BackupPreview, RestoreResult, SettingsLists } from './settings';
import type { TemplateFields, TemplateListQuery, TemplateRef, UpdateTemplateInput } from '../schemas/template';
import type { CallFilterOptions, CallListItem } from './calls';
import type {
  FollowupCounts,
  FollowupItem,
  ReminderCounts,
  ReminderEvent,
  ReminderItem,
  ReminderSummary,
} from './followups';
import type {
  Company,
  CompanyDetail,
  CompanyListItem,
  ExportResult,
  ImportAnalysis,
  ImportBatch,
  ImportFileInfo,
  ImportResult,
  ImportSheetPreview,
  LeadDetail,
  LeadFilterOptions,
  LeadListItem,
  Paged,
  SaveLeadResult,
  StatusUpdateResult,
} from './leads';
import type { MeetingCounts, MeetingItem } from './meetings';
import type { ActivityListQuery, EodExportInput, EodSaveInput, ReportExportInput } from '../schemas/report';
import type { DayRange } from '../utils/periods';
import type { Dashboard, EodReport, Interaction, PeriodReport } from './reports';
import type { Template } from './templates';

export interface AppInfo {
  name: string;
  version: string;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
  sqliteVersion: string;
  dataFolder: string;
  databasePath: string;
  isCustomDataFolder: boolean;
  isPackaged: boolean;
  schemaVersion: number;
}

export type ApiErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN' | 'INTERNAL';

export interface ApiError {
  code: ApiErrorCode;
  /** Safe, human-readable message. Never a stack trace. */
  message: string;
  /** Field-level validation messages, keyed by field path. */
  fieldErrors?: Record<string, string>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** The only surface the renderer can reach. Exposed as window.api by the preload script. */
export interface AppApi {
  app: {
    getInfo(): Promise<ApiResult<AppInfo>>;
    openDataFolder(): Promise<ApiResult<null>>;
    /** Writes an error the page could not handle to the local log file. */
    logError(input: PageError): Promise<ApiResult<null>>;
  };
  settings: {
    getAll(): Promise<ApiResult<Settings>>;
    update(input: UpdateSettingInput): Promise<ApiResult<Settings>>;
    getLists(): Promise<ApiResult<SettingsLists>>;
    listAdd(input: ListValueInput): Promise<ApiResult<null>>;
    listRename(input: ListRenameInput): Promise<ApiResult<null>>;
    listRemove(input: ListValueInput): Promise<ApiResult<null>>;
  };
  backup: {
    /** Asks for a folder. Resolves to null if the user cancels. */
    create(): Promise<ApiResult<{ filePath: string } | null>>;
    /** Asks for a file and checks it. Changes nothing. */
    choose(): Promise<ApiResult<BackupPreview | null>>;
    /** Replaces the data with the checked backup. */
    restore(input: { token: string }): Promise<ApiResult<RestoreResult>>;
  };
  leads: {
    list(input: LeadListQuery): Promise<ApiResult<Paged<LeadListItem>>>;
    get(input: { id: number }): Promise<ApiResult<LeadDetail>>;
    create(input: { lead: LeadInput; allowDuplicate: boolean }): Promise<ApiResult<SaveLeadResult>>;
    update(input: { id: number; lead: LeadInput; allowDuplicate: boolean }): Promise<ApiResult<SaveLeadResult>>;
    setStatus(input: { ids: number[]; status: string }): Promise<ApiResult<StatusUpdateResult>>;
    setArchived(input: { id: number; archived: boolean }): Promise<ApiResult<null>>;
    filterOptions(): Promise<ApiResult<LeadFilterOptions>>;
    /** Asks where to save. Resolves to null if the user cancels. */
    export(input: ExportLeadsInput): Promise<ApiResult<ExportResult | null>>;
    /** What deleting these leads would remove. Changes nothing. */
    deletePreview(input: LeadIdsInput): Promise<ApiResult<DeletionCounts>>;
    /** Backs up first, then permanently removes the leads and everything linked to them. */
    delete(input: LeadIdsInput): Promise<ApiResult<DeletionResult>>;
  };
  companies: {
    list(input: CompanyListQuery): Promise<ApiResult<Paged<CompanyListItem>>>;
    options(): Promise<ApiResult<Company[]>>;
    get(input: { id: number }): Promise<ApiResult<CompanyDetail>>;
    create(input: CompanyInput): Promise<ApiResult<{ id: number }>>;
    update(input: { id: number; company: CompanyInput }): Promise<ApiResult<{ id: number }>>;
    setArchived(input: { id: number; archived: boolean }): Promise<ApiResult<null>>;
  };
  import: {
    /** Asks for a file and reads it. Resolves to null if the user cancels. */
    selectFile(): Promise<ApiResult<ImportFileInfo | null>>;
    preview(input: { token: string; sheet: number }): Promise<ApiResult<ImportSheetPreview>>;
    analyse(input: { token: string; sheet: number; mapping: ColumnMapping }): Promise<ApiResult<ImportAnalysis>>;
    run(input: ImportRunInput): Promise<ApiResult<ImportResult>>;
    saveReport(input: { token: string }): Promise<ApiResult<ExportResult | null>>;
    /** Every upload, newest first. */
    batches(): Promise<ApiResult<ImportBatch[]>>;
    deleteBatchPreview(input: UploadRefInput): Promise<ApiResult<DeletionCounts>>;
    /** Backs up first, then removes the leads that came from this upload. */
    deleteBatch(input: UploadRefInput): Promise<ApiResult<DeletionResult>>;
  };
  calls: {
    list(input: CallListQuery): Promise<ApiResult<Paged<CallListItem>>>;
    /** Always adds a new record; saved calls cannot be changed. */
    create(input: LogCallInput): Promise<ApiResult<{ id: number }>>;
    filterOptions(): Promise<ApiResult<CallFilterOptions>>;
  };
  dashboard: {
    get(): Promise<ApiResult<Dashboard>>;
  };
  reports: {
    get(input: DayRange): Promise<ApiResult<PeriodReport>>;
    /** Asks where to save. Null when cancelled. */
    export(input: ReportExportInput): Promise<ApiResult<{ filePath: string } | null>>;
    eodGet(input: { date: string }): Promise<ApiResult<EodReport>>;
    /** Saves the summary text only; no record is changed. */
    eodSave(input: EodSaveInput): Promise<ApiResult<null>>;
    eodExport(input: EodExportInput): Promise<ApiResult<{ filePath: string } | null>>;
  };
  activities: {
    list(input: ActivityListQuery): Promise<ApiResult<Paged<Interaction>>>;
    /** Records an email, WhatsApp, LinkedIn message or note. Sends nothing. */
    create(input: RecordActivityInput): Promise<ApiResult<null>>;
  };
  followups: {
    list(input: FollowupListQuery): Promise<ApiResult<Paged<FollowupItem> & { counts: FollowupCounts }>>;
    typeOptions(): Promise<ApiResult<string[]>>;
    create(input: CreateFollowupInput): Promise<ApiResult<{ id: number }>>;
    update(input: UpdateFollowupInput): Promise<ApiResult<{ id: number }>>;
    reschedule(input: RescheduleInput): Promise<ApiResult<{ id: number }>>;
    /** Snoozes the follow-up's reminder; the follow-up keeps its time. */
    snooze(input: SnoozeInput): Promise<ApiResult<ReminderItem>>;
    complete(input: { id: number }): Promise<ApiResult<{ id: number }>>;
    cancel(input: { id: number }): Promise<ApiResult<{ id: number }>>;
  };
  reminders: {
    list(input: ReminderListQuery): Promise<ApiResult<Paged<ReminderItem> & { counts: ReminderCounts }>>;
    summary(): Promise<ApiResult<ReminderSummary>>;
    create(input: ReminderInput): Promise<ApiResult<{ id: number }>>;
    snooze(input: SnoozeInput): Promise<ApiResult<ReminderItem>>;
    /** For a follow-up's reminder this moves the follow-up too. */
    reschedule(input: RescheduleInput): Promise<ApiResult<ReminderItem>>;
    /** For a follow-up's reminder this completes the follow-up too. */
    complete(input: { id: number }): Promise<ApiResult<ReminderItem>>;
    /** Turns the reminder off; a follow-up it belongs to stays open. */
    cancel(input: { id: number }): Promise<ApiResult<ReminderItem>>;
    /** Closes the alert only. Never completes anything. */
    dismiss(input: { id: number }): Promise<ApiResult<ReminderItem>>;
  };
  meetings: {
    list(input: MeetingListQuery): Promise<ApiResult<Paged<MeetingItem> & { counts: MeetingCounts }>>;
    create(input: CreateMeetingInput): Promise<ApiResult<{ id: number }>>;
    update(input: UpdateMeetingInput): Promise<ApiResult<{ id: number }>>;
    /** Moves the meeting and its reminder, and marks it Rescheduled. */
    reschedule(input: RescheduleInput): Promise<ApiResult<{ id: number }>>;
    /** Records the outcome: Completed, Cancelled or No Show. */
    finish(input: MeetingOutcomeInput): Promise<ApiResult<{ id: number }>>;
  };
  templates: {
    list(input: TemplateListQuery): Promise<ApiResult<Template[]>>;
    create(input: TemplateFields): Promise<ApiResult<{ id: number }>>;
    update(input: UpdateTemplateInput): Promise<ApiResult<{ id: number }>>;
    duplicate(input: TemplateRef): Promise<ApiResult<{ id: number }>>;
    delete(input: TemplateRef): Promise<ApiResult<null>>;
  };
  clipboard: {
    /** Copies text for the user to paste wherever they like. */
    writeText(input: { text: string }): Promise<ApiResult<null>>;
  };
  data: {
    deleteAllPreview(): Promise<ApiResult<DeletionCounts>>;
    /** Backs up first, then removes every lead and everything linked to it. */
    deleteAll(input: { confirm: 'DELETE' }): Promise<ApiResult<DeletionResult>>;
    resetPreview(): Promise<ApiResult<ResetCounts>>;
    /** Backs up first, then returns the app to a fresh start. Keeps settings and templates. */
    reset(input: { confirm: 'RESET' }): Promise<ApiResult<DeletionResult<ResetCounts>>>;
  };
  events: {
    /** Alerts and requests from the main process. Returns a function that stops listening. */
    onReminderEvent(listener: (event: ReminderEvent) => void): () => void;
  };
}
