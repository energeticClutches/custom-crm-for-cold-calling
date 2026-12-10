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
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export const ALL_IPC_CHANNELS: readonly IpcChannel[] = Object.values(IPC_CHANNELS);
