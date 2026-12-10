/**
 * The complete allow-list of IPC channels. The preload script exposes only these,
 * and the main process registers a validated handler for each one.
 */
export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  appOpenDataFolder: 'app:open-data-folder',
  settingsGetAll: 'settings:get-all',
  leadsList: 'leads:list',
  leadsGet: 'leads:get',
  leadsCreate: 'leads:create',
  leadsUpdate: 'leads:update',
  leadsSetStatus: 'leads:set-status',
  leadsSetArchived: 'leads:set-archived',
  leadsFilterOptions: 'leads:filter-options',
  leadsExport: 'leads:export',
  companiesList: 'companies:list',
  companiesOptions: 'companies:options',
  companiesGet: 'companies:get',
  companiesCreate: 'companies:create',
  companiesUpdate: 'companies:update',
  companiesSetArchived: 'companies:set-archived',
  importSelectFile: 'import:select-file',
  importPreview: 'import:preview',
  importAnalyse: 'import:analyse',
  importRun: 'import:run',
  importSaveReport: 'import:save-report',
  callsList: 'calls:list',
  callsCreate: 'calls:create',
  callsFilterOptions: 'calls:filter-options',
  activitiesCreate: 'activities:create',
  followupsList: 'followups:list',
  followupsTypeOptions: 'followups:type-options',
  followupsCreate: 'followups:create',
  followupsUpdate: 'followups:update',
  followupsReschedule: 'followups:reschedule',
  followupsSnooze: 'followups:snooze',
  followupsComplete: 'followups:complete',
  followupsCancel: 'followups:cancel',
  remindersList: 'reminders:list',
  remindersSummary: 'reminders:summary',
  remindersCreate: 'reminders:create',
  remindersSnooze: 'reminders:snooze',
  remindersReschedule: 'reminders:reschedule',
  remindersComplete: 'reminders:complete',
  remindersCancel: 'reminders:cancel',
  remindersDismiss: 'reminders:dismiss',
  meetingsList: 'meetings:list',
  meetingsCreate: 'meetings:create',
  meetingsUpdate: 'meetings:update',
  meetingsReschedule: 'meetings:reschedule',
  meetingsFinish: 'meetings:finish',
  templatesList: 'templates:list',
  templatesCreate: 'templates:create',
  templatesUpdate: 'templates:update',
  templatesDuplicate: 'templates:duplicate',
  templatesDelete: 'templates:delete',
  clipboardWriteText: 'clipboard:write-text',
  dashboardGet: 'dashboard:get',
  reportsGet: 'reports:get',
  reportsExport: 'reports:export',
  reportsEodGet: 'reports:eod-get',
  reportsEodSave: 'reports:eod-save',
  reportsEodExport: 'reports:eod-export',
  activitiesList: 'activities:list',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export const ALL_IPC_CHANNELS: readonly IpcChannel[] = Object.values(IPC_CHANNELS);

/**
 * The only messages the main process pushes to the renderer. The preload script passes
 * the payload alone to the page's callback, never the IPC event.
 */
export const IPC_EVENTS = {
  reminders: 'reminders:event',
} as const;
