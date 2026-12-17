import { format } from 'date-fns';
import { IPC_EVENTS } from '../../shared/constants/ipc';
import type { ReminderEvent, ReminderItem } from '../../shared/types/followups';
import type { ReminderNotifier } from '../services/reminder-engine';

/** The parts of BrowserWindow the notifier uses, so it can be tested without Electron. */
export interface NotifiableWindow {
  isDestroyed(): boolean;
  isMinimized(): boolean;
  isFocused(): boolean;
  restore(): void;
  show(): void;
  focus(): void;
  flashFrame(flag: boolean): void;
  webContents: { send(channel: string, payload: unknown): void };
}

/** The parts of Electron's Notification the notifier uses. */
export interface DesktopNotification {
  on(event: 'click' | 'close' | 'failed', listener: (...args: unknown[]) => void): unknown;
  show(): void;
  close(): void;
}

export interface DesktopNotifierDeps {
  getWindow: () => NotifiableWindow | null;
  isSupported: () => boolean;
  createNotification: (options: { title: string; body: string; silent: boolean }) => DesktopNotification;
  /** Read on every alert, so a settings change applies straight away. */
  getPreferences: () => { enabled: boolean; sound: boolean; dateFormat: string; timeFormat: string };
  log: { warn(message: string, err?: unknown): void; info(message: string): void };
}

/** At most this many Windows notifications at once; the rest are summed up in one more. */
export const MAX_DESKTOP_NOTIFICATIONS = 3;

/**
 * Windows and in-app alerts for the reminder engine. The in-app alert is always sent
 * (the page shows it when the window is next looked at); the Windows notification
 * appears even when the window is minimised or behind other windows. Clicking it brings
 * the app forward and opens the lead.
 */
export function createDesktopNotifier(deps: DesktopNotifierDeps): ReminderNotifier {
  // Electron drops click handlers of notifications that are garbage-collected; keep them.
  const live = new Set<DesktopNotification>();
  /** Which reminder each notification on screen belongs to (none for the "more reminders" summary). */
  const shownFor = new Map<DesktopNotification, number>();

  function send(event: ReminderEvent): void {
    const win = deps.getWindow();
    if (win && !win.isDestroyed()) win.webContents.send(IPC_EVENTS.reminders, event);
  }

  function bringForward(): void {
    const win = deps.getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.flashFrame(false);
  }

  function showDesktop(title: string, body: string, sound: boolean, onClick: () => void, reminderId?: number): void {
    const notification = deps.createNotification({ title, body, silent: !sound });
    live.add(notification);
    if (reminderId !== undefined) shownFor.set(notification, reminderId);
    const forget = () => {
      live.delete(notification);
      shownFor.delete(notification);
    };
    notification.on('click', () => {
      forget();
      bringForward();
      onClick();
    });
    notification.on('close', forget);
    notification.on('failed', (_event, error) => {
      forget();
      deps.log.warn('A Windows notification could not be shown', error);
    });
    notification.show();
  }

  return {
    due(reminders: ReminderItem[]): void {
      send({ kind: 'due', reminders });
      const prefs = deps.getPreferences();
      const win = deps.getWindow();
      if (win && !win.isDestroyed() && (win.isMinimized() || !win.isFocused())) win.flashFrame(true);
      if (!prefs.enabled) return;
      if (!deps.isSupported()) {
        deps.log.warn('Windows notifications are not supported here; reminders are shown inside the app only.');
        return;
      }
      const when = (iso: string) => format(new Date(iso), `${prefs.dateFormat}, ${prefs.timeFormat}`);
      for (const r of reminders.slice(0, MAX_DESKTOP_NOTIFICATIONS)) {
        const who = [r.contactName, r.companyName].filter(Boolean).join(', ');
        const body = [who, `${r.type}, due ${when(r.dueAt)}`].filter(Boolean).join('\n');
        showDesktop(
          `Reminder: ${r.title}`,
          body,
          prefs.sound,
          () => send(r.leadId !== null ? { kind: 'open-lead', leadId: r.leadId } : { kind: 'open-reminders' }),
          r.id,
        );
      }
      const rest = reminders.length - MAX_DESKTOP_NOTIFICATIONS;
      if (rest > 0) {
        showDesktop(`${rest} more reminder${rest === 1 ? '' : 's'} due`, 'Open AI Lead Desk to see them.', false, () =>
          send({ kind: 'open-reminders' }),
        );
      }
    },
    removed(reminderIds: number[]): void {
      const gone = new Set(reminderIds);
      for (const [notification, id] of [...shownFor]) {
        if (!gone.has(id)) continue;
        try {
          notification.close();
        } catch (err) {
          deps.log.warn('A Windows notification for a deleted reminder could not be closed', err);
        }
        live.delete(notification);
        shownFor.delete(notification);
      }
      send({ kind: 'removed' });
    },
    missed(reminders: ReminderItem[]): void {
      // Shown inside the app when the page loads (it asks for the summary). No Windows notification.
      deps.log.info(`${reminders.length} reminder(s) became due while the app was closed and are shown as missed.`);
      send({ kind: 'missed', reminders });
    },
  };
}
