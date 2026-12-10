import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import {
  cancelReminderTask,
  completeReminderTask,
  createFollowup,
  dismissReminder,
  finishFollowup,
  followupTypeOptions,
  listFollowups,
  rescheduleFollowup,
  rescheduleReminderTask,
  snoozeFollowup,
  updateFollowup,
} from '../services/followups.service';
import { createReminder, getReminderSummary, listReminders, snoozeReminder } from '../services/reminders.service';
import type { createIpcRegistry } from './registry';

export interface FollowupIpcOptions {
  now?: () => Date;
  /** Called after anything that changes reminders, so a reminder due right away alerts at once. */
  onRemindersChanged?: () => void;
}

/** Follow-ups and reminders. Each action runs in one transaction in the services. */
export function registerFollowupsIpc(
  registry: ReturnType<typeof createIpcRegistry>,
  db: Db,
  options: FollowupIpcOptions = {},
): void {
  const now = options.now ?? (() => new Date());
  const changed = <T>(result: T): T => {
    options.onRemindersChanged?.();
    return result;
  };

  registry.register(IPC_CHANNELS.followupsList, (query) => listFollowups(db, query, now()));
  registry.register(IPC_CHANNELS.followupsTypeOptions, () => followupTypeOptions(db));
  registry.register(IPC_CHANNELS.followupsCreate, (input) => changed(createFollowup(db, input, now())));
  registry.register(IPC_CHANNELS.followupsUpdate, ({ id, followup }) => changed(updateFollowup(db, id, followup, now())));
  registry.register(IPC_CHANNELS.followupsReschedule, ({ id, at }) => changed(rescheduleFollowup(db, id, at, now())));
  registry.register(IPC_CHANNELS.followupsSnooze, (input) => changed(snoozeFollowup(db, input, now())));
  registry.register(IPC_CHANNELS.followupsComplete, ({ id }) => changed(finishFollowup(db, id, 'Completed', now())));
  registry.register(IPC_CHANNELS.followupsCancel, ({ id }) => changed(finishFollowup(db, id, 'Cancelled', now())));

  registry.register(IPC_CHANNELS.remindersList, (query) => listReminders(db, query, now()));
  registry.register(IPC_CHANNELS.remindersSummary, () => getReminderSummary(db, now()));
  registry.register(IPC_CHANNELS.remindersCreate, (input) => changed(createReminder(db, input, now())));
  registry.register(IPC_CHANNELS.remindersSnooze, (input) => changed(snoozeReminder(db, input, now())));
  registry.register(IPC_CHANNELS.remindersReschedule, ({ id, at }) => changed(rescheduleReminderTask(db, id, at, now())));
  registry.register(IPC_CHANNELS.remindersComplete, ({ id }) => changed(completeReminderTask(db, id, now())));
  registry.register(IPC_CHANNELS.remindersCancel, ({ id }) => changed(cancelReminderTask(db, id, now())));
  registry.register(IPC_CHANNELS.remindersDismiss, ({ id }) => changed(dismissReminder(db, id, now())));
}
