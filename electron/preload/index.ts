import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, IPC_EVENTS } from '../../shared/constants/ipc';
import type { AppApi } from '../../shared/types/api';
import type { ReminderEvent } from '../../shared/types/followups';

/**
 * The renderer's only bridge to the main process. Each function calls one fixed,
 * allow-listed channel; the renderer cannot choose a channel name, and ipcRenderer
 * itself is never exposed.
 */
const api: AppApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
    openDataFolder: () => ipcRenderer.invoke(IPC_CHANNELS.appOpenDataFolder),
    logError: (input) => ipcRenderer.invoke(IPC_CHANNELS.appLogError, input),
  },
  settings: {
    getAll: () => ipcRenderer.invoke(IPC_CHANNELS.settingsGetAll),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.settingsUpdate, input),
    getLists: () => ipcRenderer.invoke(IPC_CHANNELS.settingsGetLists),
    listAdd: (input) => ipcRenderer.invoke(IPC_CHANNELS.settingsListAdd, input),
    listRename: (input) => ipcRenderer.invoke(IPC_CHANNELS.settingsListRename, input),
    listRemove: (input) => ipcRenderer.invoke(IPC_CHANNELS.settingsListRemove, input),
  },
  backup: {
    create: () => ipcRenderer.invoke(IPC_CHANNELS.backupCreate),
    choose: () => ipcRenderer.invoke(IPC_CHANNELS.backupChoose),
    restore: (input) => ipcRenderer.invoke(IPC_CHANNELS.backupRestore, input),
  },
  leads: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsList, input),
    get: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsGet, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsUpdate, input),
    setStatus: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsSetStatus, input),
    setArchived: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsSetArchived, input),
    filterOptions: () => ipcRenderer.invoke(IPC_CHANNELS.leadsFilterOptions),
    export: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsExport, input),
    deletePreview: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsDeletePreview, input),
    delete: (input) => ipcRenderer.invoke(IPC_CHANNELS.leadsDelete, input),
  },
  companies: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.companiesList, input),
    options: () => ipcRenderer.invoke(IPC_CHANNELS.companiesOptions),
    get: (input) => ipcRenderer.invoke(IPC_CHANNELS.companiesGet, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.companiesCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.companiesUpdate, input),
    setArchived: (input) => ipcRenderer.invoke(IPC_CHANNELS.companiesSetArchived, input),
  },
  import: {
    selectFile: () => ipcRenderer.invoke(IPC_CHANNELS.importSelectFile),
    preview: (input) => ipcRenderer.invoke(IPC_CHANNELS.importPreview, input),
    analyse: (input) => ipcRenderer.invoke(IPC_CHANNELS.importAnalyse, input),
    run: (input) => ipcRenderer.invoke(IPC_CHANNELS.importRun, input),
    saveReport: (input) => ipcRenderer.invoke(IPC_CHANNELS.importSaveReport, input),
    batches: () => ipcRenderer.invoke(IPC_CHANNELS.importBatchesList),
    deleteBatchPreview: (input) => ipcRenderer.invoke(IPC_CHANNELS.importBatchDeletePreview, input),
    deleteBatch: (input) => ipcRenderer.invoke(IPC_CHANNELS.importBatchDelete, input),
  },
  calls: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.callsList, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.callsCreate, input),
    filterOptions: () => ipcRenderer.invoke(IPC_CHANNELS.callsFilterOptions),
  },
  dashboard: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.dashboardGet),
  },
  reports: {
    get: (input) => ipcRenderer.invoke(IPC_CHANNELS.reportsGet, input),
    export: (input) => ipcRenderer.invoke(IPC_CHANNELS.reportsExport, input),
    eodGet: (input) => ipcRenderer.invoke(IPC_CHANNELS.reportsEodGet, input),
    eodSave: (input) => ipcRenderer.invoke(IPC_CHANNELS.reportsEodSave, input),
    eodExport: (input) => ipcRenderer.invoke(IPC_CHANNELS.reportsEodExport, input),
  },
  activities: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.activitiesList, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.activitiesCreate, input),
  },
  followups: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsList, input),
    typeOptions: () => ipcRenderer.invoke(IPC_CHANNELS.followupsTypeOptions),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsUpdate, input),
    reschedule: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsReschedule, input),
    snooze: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsSnooze, input),
    complete: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsComplete, input),
    cancel: (input) => ipcRenderer.invoke(IPC_CHANNELS.followupsCancel, input),
  },
  reminders: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersList, input),
    summary: () => ipcRenderer.invoke(IPC_CHANNELS.remindersSummary),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersCreate, input),
    snooze: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersSnooze, input),
    reschedule: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersReschedule, input),
    complete: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersComplete, input),
    cancel: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersCancel, input),
    dismiss: (input) => ipcRenderer.invoke(IPC_CHANNELS.remindersDismiss, input),
  },
  meetings: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.meetingsList, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.meetingsCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.meetingsUpdate, input),
    reschedule: (input) => ipcRenderer.invoke(IPC_CHANNELS.meetingsReschedule, input),
    finish: (input) => ipcRenderer.invoke(IPC_CHANNELS.meetingsFinish, input),
  },
  templates: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.templatesList, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.templatesCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.templatesUpdate, input),
    duplicate: (input) => ipcRenderer.invoke(IPC_CHANNELS.templatesDuplicate, input),
    delete: (input) => ipcRenderer.invoke(IPC_CHANNELS.templatesDelete, input),
  },
  clipboard: {
    writeText: (input) => ipcRenderer.invoke(IPC_CHANNELS.clipboardWriteText, input),
  },
  data: {
    deleteAllPreview: () => ipcRenderer.invoke(IPC_CHANNELS.dataDeleteAllPreview),
    deleteAll: (input) => ipcRenderer.invoke(IPC_CHANNELS.dataDeleteAll, input),
    resetPreview: () => ipcRenderer.invoke(IPC_CHANNELS.dataResetPreview),
    reset: (input) => ipcRenderer.invoke(IPC_CHANNELS.dataReset, input),
  },
  events: {
    onReminderEvent: (listener) => {
      // Only the payload reaches the page; the IPC event (and its sender) never does.
      const handler = (_event: unknown, payload: ReminderEvent) => listener(payload);
      ipcRenderer.on(IPC_EVENTS.reminders, handler);
      return () => {
        ipcRenderer.removeListener(IPC_EVENTS.reminders, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld('api', Object.freeze(api));
