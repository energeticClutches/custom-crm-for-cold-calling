import type { ApiError, ApiResult, AppApi } from '@shared/types/api';

/** The argument of one window.api function. */
type Input<G extends keyof AppApi, F extends keyof AppApi[G]> = AppApi[G][F] extends (input: infer I) => unknown ? I : never;

/** Thrown by unwrap() so pages can show the safe message from the main process. */
export class ApiCallError extends Error {
  readonly code: ApiError['code'];
  readonly fieldErrors: Record<string, string>;

  constructor(error: ApiError) {
    super(error.message);
    this.name = 'ApiCallError';
    this.code = error.code;
    this.fieldErrors = error.fieldErrors ?? {};
  }
}

export async function unwrap<T>(call: Promise<ApiResult<T>>): Promise<T> {
  const result = await call;
  if (!result.ok) throw new ApiCallError(result.error);
  return result.data;
}

/** A user-facing message for any error, never a stack trace. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiCallError) return err.message;
  return 'Something went wrong. Please try again.';
}

export const api = {
  app: {
    getInfo: () => unwrap(window.api.app.getInfo()),
    openDataFolder: () => unwrap(window.api.app.openDataFolder()),
  },
  settings: {
    getAll: () => unwrap(window.api.settings.getAll()),
    update: (input: Input<'settings', 'update'>) => unwrap(window.api.settings.update(input)),
    getLists: () => unwrap(window.api.settings.getLists()),
    listAdd: (input: Input<'settings', 'listAdd'>) => unwrap(window.api.settings.listAdd(input)),
    listRename: (input: Input<'settings', 'listRename'>) => unwrap(window.api.settings.listRename(input)),
    listRemove: (input: Input<'settings', 'listRemove'>) => unwrap(window.api.settings.listRemove(input)),
  },
  backup: {
    create: () => unwrap(window.api.backup.create()),
    choose: () => unwrap(window.api.backup.choose()),
    restore: (token: string) => unwrap(window.api.backup.restore({ token })),
  },
  leads: {
    list: (input: Input<'leads', 'list'>) => unwrap(window.api.leads.list(input)),
    get: (id: number) => unwrap(window.api.leads.get({ id })),
    create: (input: Input<'leads', 'create'>) => unwrap(window.api.leads.create(input)),
    update: (input: Input<'leads', 'update'>) => unwrap(window.api.leads.update(input)),
    setStatus: (ids: number[], status: string) => unwrap(window.api.leads.setStatus({ ids, status })),
    setArchived: (id: number, archived: boolean) => unwrap(window.api.leads.setArchived({ id, archived })),
    filterOptions: () => unwrap(window.api.leads.filterOptions()),
    export: (input: Input<'leads', 'export'>) => unwrap(window.api.leads.export(input)),
    deletePreview: (ids: number[]) => unwrap(window.api.leads.deletePreview({ ids })),
    delete: (ids: number[]) => unwrap(window.api.leads.delete({ ids })),
  },
  companies: {
    list: (input: Input<'companies', 'list'>) => unwrap(window.api.companies.list(input)),
    options: () => unwrap(window.api.companies.options()),
    get: (id: number) => unwrap(window.api.companies.get({ id })),
    create: (input: Input<'companies', 'create'>) => unwrap(window.api.companies.create(input)),
    update: (input: Input<'companies', 'update'>) => unwrap(window.api.companies.update(input)),
    setArchived: (id: number, archived: boolean) => unwrap(window.api.companies.setArchived({ id, archived })),
  },
  import: {
    selectFile: () => unwrap(window.api.import.selectFile()),
    preview: (input: Input<'import', 'preview'>) => unwrap(window.api.import.preview(input)),
    analyse: (input: Input<'import', 'analyse'>) => unwrap(window.api.import.analyse(input)),
    run: (input: Input<'import', 'run'>) => unwrap(window.api.import.run(input)),
    saveReport: (token: string) => unwrap(window.api.import.saveReport({ token })),
    batches: () => unwrap(window.api.import.batches()),
    deleteBatchPreview: (batchId: number) => unwrap(window.api.import.deleteBatchPreview({ batchId })),
    deleteBatch: (batchId: number) => unwrap(window.api.import.deleteBatch({ batchId })),
  },
  data: {
    deleteAllPreview: () => unwrap(window.api.data.deleteAllPreview()),
    deleteAll: () => unwrap(window.api.data.deleteAll({ confirm: 'DELETE' })),
    resetPreview: () => unwrap(window.api.data.resetPreview()),
    reset: () => unwrap(window.api.data.reset({ confirm: 'RESET' })),
  },
  calls: {
    list: (input: Input<'calls', 'list'>) => unwrap(window.api.calls.list(input)),
    create: (input: Input<'calls', 'create'>) => unwrap(window.api.calls.create(input)),
    filterOptions: () => unwrap(window.api.calls.filterOptions()),
  },
  dashboard: {
    get: () => unwrap(window.api.dashboard.get()),
  },
  reports: {
    get: (input: Input<'reports', 'get'>) => unwrap(window.api.reports.get(input)),
    export: (input: Input<'reports', 'export'>) => unwrap(window.api.reports.export(input)),
    eodGet: (date: string) => unwrap(window.api.reports.eodGet({ date })),
    eodSave: (input: Input<'reports', 'eodSave'>) => unwrap(window.api.reports.eodSave(input)),
    eodExport: (input: Input<'reports', 'eodExport'>) => unwrap(window.api.reports.eodExport(input)),
  },
  activities: {
    list: (input: Input<'activities', 'list'>) => unwrap(window.api.activities.list(input)),
    create: (input: Input<'activities', 'create'>) => unwrap(window.api.activities.create(input)),
  },
  followups: {
    list: (input: Input<'followups', 'list'>) => unwrap(window.api.followups.list(input)),
    typeOptions: () => unwrap(window.api.followups.typeOptions()),
    create: (input: Input<'followups', 'create'>) => unwrap(window.api.followups.create(input)),
    update: (input: Input<'followups', 'update'>) => unwrap(window.api.followups.update(input)),
    reschedule: (input: Input<'followups', 'reschedule'>) => unwrap(window.api.followups.reschedule(input)),
    snooze: (input: Input<'followups', 'snooze'>) => unwrap(window.api.followups.snooze(input)),
    complete: (id: number) => unwrap(window.api.followups.complete({ id })),
    cancel: (id: number) => unwrap(window.api.followups.cancel({ id })),
  },
  reminders: {
    list: (input: Input<'reminders', 'list'>) => unwrap(window.api.reminders.list(input)),
    summary: () => unwrap(window.api.reminders.summary()),
    create: (input: Input<'reminders', 'create'>) => unwrap(window.api.reminders.create(input)),
    snooze: (input: Input<'reminders', 'snooze'>) => unwrap(window.api.reminders.snooze(input)),
    reschedule: (input: Input<'reminders', 'reschedule'>) => unwrap(window.api.reminders.reschedule(input)),
    complete: (id: number) => unwrap(window.api.reminders.complete({ id })),
    cancel: (id: number) => unwrap(window.api.reminders.cancel({ id })),
    dismiss: (id: number) => unwrap(window.api.reminders.dismiss({ id })),
  },
  meetings: {
    list: (input: Input<'meetings', 'list'>) => unwrap(window.api.meetings.list(input)),
    create: (input: Input<'meetings', 'create'>) => unwrap(window.api.meetings.create(input)),
    update: (input: Input<'meetings', 'update'>) => unwrap(window.api.meetings.update(input)),
    reschedule: (input: Input<'meetings', 'reschedule'>) => unwrap(window.api.meetings.reschedule(input)),
    finish: (input: Input<'meetings', 'finish'>) => unwrap(window.api.meetings.finish(input)),
  },
  templates: {
    list: (input: Input<'templates', 'list'>) => unwrap(window.api.templates.list(input)),
    create: (input: Input<'templates', 'create'>) => unwrap(window.api.templates.create(input)),
    update: (input: Input<'templates', 'update'>) => unwrap(window.api.templates.update(input)),
    duplicate: (input: Input<'templates', 'duplicate'>) => unwrap(window.api.templates.duplicate(input)),
    delete: (input: Input<'templates', 'delete'>) => unwrap(window.api.templates.delete(input)),
  },
  copyText: (text: string) => unwrap(window.api.clipboard.writeText({ text })),
  /** Not wrapped: a subscription, not a call. */
  onReminderEvent: (listener: Parameters<typeof window.api.events.onReminderEvent>[0]) =>
    window.api.events.onReminderEvent(listener),
};
