import { z } from 'zod';
import { IPC_CHANNELS, type IpcChannel } from '../constants/ipc';
import { callListQuerySchema, logCallSchema, recordActivitySchema } from './activity';
import {
  createFollowupSchema,
  followupListQuerySchema,
  reminderInputSchema,
  reminderListQuerySchema,
  rescheduleSchema,
  snoozeSchema,
  updateFollowupSchema,
} from './followup';
import { deleteAllLeadsSchema, leadIdsSchema, resetAppSchema, uploadRefSchema } from './deletion';
import { importAnalyseSchema, importPreviewSchema, importRunSchema, importTokenSchema } from './import';
import {
  companyInputSchema,
  companyListQuerySchema,
  createLeadSchema,
  exportLeadsSchema,
  idSchema,
  leadListQuerySchema,
  setArchivedSchema,
  setStatusSchema,
  updateCompanySchema,
  updateLeadSchema,
} from './lead';
import { createMeetingSchema, meetingListQuerySchema, meetingOutcomeSchema, updateMeetingSchema } from './meeting';
import {
  activityListQuerySchema,
  eodDateSchema,
  eodExportSchema,
  eodSaveSchema,
  reportExportSchema,
  reportRangeSchema,
} from './report';
import { listRenameSchema, listValueSchema, restoreTokenSchema, updateSettingSchema } from './settings';
import {
  clipboardTextSchema,
  templateFieldsSchema,
  templateListQuerySchema,
  templateRefSchema,
  updateTemplateSchema,
} from './template';

/** An error the page could not handle, for the local log file. */
export const pageErrorSchema = z.strictObject({ message: z.string().min(1).max(500), detail: z.string().max(4000) });
export type PageError = z.infer<typeof pageErrorSchema>;

/** Calls that take no input must be sent with no payload at all. */
export const noPayload = z.undefined();

/** Input schema for every allow-listed IPC channel. */
export const ipcInputSchemas = {
  [IPC_CHANNELS.appGetInfo]: noPayload,
  [IPC_CHANNELS.appOpenDataFolder]: noPayload,
  [IPC_CHANNELS.settingsGetAll]: noPayload,
  [IPC_CHANNELS.settingsUpdate]: updateSettingSchema,
  [IPC_CHANNELS.settingsGetLists]: noPayload,
  [IPC_CHANNELS.settingsListAdd]: listValueSchema,
  [IPC_CHANNELS.settingsListRename]: listRenameSchema,
  [IPC_CHANNELS.settingsListRemove]: listValueSchema,
  [IPC_CHANNELS.backupCreate]: noPayload,
  [IPC_CHANNELS.backupChoose]: noPayload,
  [IPC_CHANNELS.backupRestore]: restoreTokenSchema,
  [IPC_CHANNELS.appLogError]: pageErrorSchema,
  [IPC_CHANNELS.leadsList]: leadListQuerySchema,
  [IPC_CHANNELS.leadsGet]: idSchema,
  [IPC_CHANNELS.leadsCreate]: createLeadSchema,
  [IPC_CHANNELS.leadsUpdate]: updateLeadSchema,
  [IPC_CHANNELS.leadsSetStatus]: setStatusSchema,
  [IPC_CHANNELS.leadsSetArchived]: setArchivedSchema,
  [IPC_CHANNELS.leadsFilterOptions]: noPayload,
  [IPC_CHANNELS.leadsExport]: exportLeadsSchema,
  [IPC_CHANNELS.leadsDeletePreview]: leadIdsSchema,
  [IPC_CHANNELS.leadsDelete]: leadIdsSchema,
  [IPC_CHANNELS.companiesList]: companyListQuerySchema,
  [IPC_CHANNELS.companiesOptions]: noPayload,
  [IPC_CHANNELS.companiesGet]: idSchema,
  [IPC_CHANNELS.companiesCreate]: companyInputSchema,
  [IPC_CHANNELS.companiesUpdate]: updateCompanySchema,
  [IPC_CHANNELS.companiesSetArchived]: setArchivedSchema,
  [IPC_CHANNELS.importSelectFile]: noPayload,
  [IPC_CHANNELS.importPreview]: importPreviewSchema,
  [IPC_CHANNELS.importAnalyse]: importAnalyseSchema,
  [IPC_CHANNELS.importRun]: importRunSchema,
  [IPC_CHANNELS.importSaveReport]: importTokenSchema,
  [IPC_CHANNELS.importBatchesList]: noPayload,
  [IPC_CHANNELS.importBatchDeletePreview]: uploadRefSchema,
  [IPC_CHANNELS.importBatchDelete]: uploadRefSchema,
  [IPC_CHANNELS.callsList]: callListQuerySchema,
  [IPC_CHANNELS.callsCreate]: logCallSchema,
  [IPC_CHANNELS.callsFilterOptions]: noPayload,
  [IPC_CHANNELS.activitiesCreate]: recordActivitySchema,
  [IPC_CHANNELS.followupsList]: followupListQuerySchema,
  [IPC_CHANNELS.followupsTypeOptions]: noPayload,
  [IPC_CHANNELS.followupsCreate]: createFollowupSchema,
  [IPC_CHANNELS.followupsUpdate]: updateFollowupSchema,
  [IPC_CHANNELS.followupsReschedule]: rescheduleSchema,
  [IPC_CHANNELS.followupsSnooze]: snoozeSchema,
  [IPC_CHANNELS.followupsComplete]: idSchema,
  [IPC_CHANNELS.followupsCancel]: idSchema,
  [IPC_CHANNELS.remindersList]: reminderListQuerySchema,
  [IPC_CHANNELS.remindersSummary]: noPayload,
  [IPC_CHANNELS.remindersCreate]: reminderInputSchema,
  [IPC_CHANNELS.remindersSnooze]: snoozeSchema,
  [IPC_CHANNELS.remindersReschedule]: rescheduleSchema,
  [IPC_CHANNELS.remindersComplete]: idSchema,
  [IPC_CHANNELS.remindersCancel]: idSchema,
  [IPC_CHANNELS.remindersDismiss]: idSchema,
  [IPC_CHANNELS.meetingsList]: meetingListQuerySchema,
  [IPC_CHANNELS.meetingsCreate]: createMeetingSchema,
  [IPC_CHANNELS.meetingsUpdate]: updateMeetingSchema,
  [IPC_CHANNELS.meetingsReschedule]: rescheduleSchema,
  [IPC_CHANNELS.meetingsFinish]: meetingOutcomeSchema,
  [IPC_CHANNELS.templatesList]: templateListQuerySchema,
  [IPC_CHANNELS.templatesCreate]: templateFieldsSchema,
  [IPC_CHANNELS.templatesUpdate]: updateTemplateSchema,
  [IPC_CHANNELS.templatesDuplicate]: templateRefSchema,
  [IPC_CHANNELS.templatesDelete]: templateRefSchema,
  [IPC_CHANNELS.clipboardWriteText]: clipboardTextSchema,
  [IPC_CHANNELS.dashboardGet]: noPayload,
  [IPC_CHANNELS.reportsGet]: reportRangeSchema,
  [IPC_CHANNELS.reportsExport]: reportExportSchema,
  [IPC_CHANNELS.reportsEodGet]: eodDateSchema,
  [IPC_CHANNELS.reportsEodSave]: eodSaveSchema,
  [IPC_CHANNELS.reportsEodExport]: eodExportSchema,
  [IPC_CHANNELS.activitiesList]: activityListQuerySchema,
  [IPC_CHANNELS.dataDeleteAllPreview]: noPayload,
  [IPC_CHANNELS.dataDeleteAll]: deleteAllLeadsSchema,
  [IPC_CHANNELS.dataResetPreview]: noPayload,
  [IPC_CHANNELS.dataReset]: resetAppSchema,
} satisfies Record<IpcChannel, z.ZodType>;
