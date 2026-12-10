import type { Db } from '../../database/db';
import { IPC_CHANNELS } from '../../shared/constants/ipc';
import {
  createMeeting,
  finishMeeting,
  listMeetings,
  rescheduleMeeting,
  updateMeeting,
} from '../services/meetings.service';
import type { FollowupIpcOptions } from './followups.ipc';
import type { createIpcRegistry } from './registry';

/** Meetings. Changes can move a reminder, so the reminder engine is told. */
export function registerMeetingsIpc(
  registry: ReturnType<typeof createIpcRegistry>,
  db: Db,
  options: FollowupIpcOptions = {},
): void {
  const now = options.now ?? (() => new Date());
  const changed = <T>(result: T): T => {
    options.onRemindersChanged?.();
    return result;
  };

  registry.register(IPC_CHANNELS.meetingsList, (query) => listMeetings(db, query, now()));
  registry.register(IPC_CHANNELS.meetingsCreate, (input) => changed(createMeeting(db, input, now())));
  registry.register(IPC_CHANNELS.meetingsUpdate, ({ id, meeting }) => changed(updateMeeting(db, id, meeting, now())));
  registry.register(IPC_CHANNELS.meetingsReschedule, ({ id, at }) => changed(rescheduleMeeting(db, id, at, now())));
  registry.register(IPC_CHANNELS.meetingsFinish, ({ id, status }) => changed(finishMeeting(db, id, status, now())));
}
