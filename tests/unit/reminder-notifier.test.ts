import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IPC_EVENTS } from '../../shared/constants/ipc';
import type { ReminderItem } from '../../shared/types/followups';
import {
  createDesktopNotifier,
  type DesktopNotification,
  type NotifiableWindow,
} from '../../electron/main/notifications';

function reminder(id: number, overrides: Partial<ReminderItem> = {}): ReminderItem {
  return {
    id,
    leadId: 7,
    contactName: 'Test Contact',
    companyName: 'Synthetic Co',
    leadArchived: false,
    followupId: null,
    meetingId: null,
    title: `TEST reminder ${id}`,
    description: '',
    type: 'Call',
    scheduledAt: '2026-12-10T05:30:00.000Z',
    snoozedUntil: null,
    dueAt: '2026-12-10T05:30:00.000Z',
    state: 'Due',
    missed: false,
    notifiedAt: '2026-12-10T05:30:00.000Z',
    dismissedAt: null,
    completedAt: null,
    ...overrides,
  };
}

function setup(state: { minimised: boolean; focused: boolean; enabled?: boolean; supported?: boolean }) {
  const sent: { channel: string; payload: unknown }[] = [];
  const calls: string[] = [];
  const shown: { options: { title: string; body: string; silent: boolean }; handlers: Record<string, () => void>; closed: boolean }[] = [];
  const win: NotifiableWindow = {
    isDestroyed: () => false,
    isMinimized: () => state.minimised,
    isFocused: () => state.focused,
    restore: () => {
      calls.push('restore');
      state.minimised = false;
    },
    show: () => calls.push('show'),
    focus: () => calls.push('focus'),
    flashFrame: (flag) => calls.push(`flash:${flag}`),
    webContents: { send: (channel, payload) => sent.push({ channel, payload }) },
  };
  const notifier = createDesktopNotifier({
    getWindow: () => win,
    isSupported: () => state.supported ?? true,
    createNotification: (options) => {
      const entry = { options, handlers: {} as Record<string, () => void>, closed: false };
      const n: DesktopNotification = {
        on: (event, listener) => {
          entry.handlers[event] = listener as () => void;
          return n;
        },
        show: () => shown.push(entry),
        close: () => {
          entry.closed = true;
        },
      };
      return n;
    },
    getPreferences: () => ({ enabled: state.enabled ?? true, sound: true, dateFormat: 'dd MMM yyyy', timeFormat: 'HH:mm' }),
    log: { warn: () => undefined, info: () => undefined },
  });
  return { notifier, sent, calls, shown };
}

describe('desktop notifier', () => {
  it('B: alerts while the window is minimised: Windows notification, in-app alert and taskbar flash', () => {
    const s = setup({ minimised: true, focused: false });
    s.notifier.due([reminder(1)]);
    expect(s.shown).toHaveLength(1);
    expect(s.shown[0]!.options.title).toBe('Reminder: TEST reminder 1');
    expect(s.shown[0]!.options.body).toContain('Test Contact, Synthetic Co');
    expect(s.sent).toEqual([{ channel: IPC_EVENTS.reminders, payload: { kind: 'due', reminders: [reminder(1)] } }]);
    expect(s.calls).toContain('flash:true');

    // Clicking it restores the window and opens the lead.
    s.shown[0]!.handlers['click']!();
    expect(s.calls).toEqual(expect.arrayContaining(['restore', 'show', 'focus']));
    expect(s.sent.at(-1)).toEqual({ channel: IPC_EVENTS.reminders, payload: { kind: 'open-lead', leadId: 7 } });
  });

  it('A: alerts while the window is open and focused, without flashing', () => {
    const s = setup({ minimised: false, focused: true });
    s.notifier.due([reminder(1)]);
    expect(s.shown).toHaveLength(1);
    expect(s.sent).toHaveLength(1);
    expect(s.calls).not.toContain('flash:true');
  });

  it('limits Windows notifications and sums up the rest', () => {
    const s = setup({ minimised: false, focused: true });
    s.notifier.due([1, 2, 3, 4, 5].map((id) => reminder(id)));
    expect(s.shown.map((n) => n.options.title)).toEqual([
      'Reminder: TEST reminder 1',
      'Reminder: TEST reminder 2',
      'Reminder: TEST reminder 3',
      '2 more reminders due',
    ]);
  });

  it('still alerts inside the app when Windows notifications are off or unsupported', () => {
    for (const state of [{ enabled: false }, { supported: false }]) {
      const s = setup({ minimised: false, focused: true, ...state });
      s.notifier.due([reminder(1)]);
      expect(s.shown).toHaveLength(0);
      expect(s.sent).toHaveLength(1);
    }
  });

  it('reports missed reminders inside the app only', () => {
    const s = setup({ minimised: false, focused: true });
    s.notifier.missed([reminder(1, { missed: true })]);
    expect(s.shown).toHaveLength(0);
    expect(s.sent[0]!.payload).toMatchObject({ kind: 'missed' });
  });
});

describe('deleted reminders', () => {
  it('closes the Windows notifications of deleted reminders only, and tells the page', () => {
    const s = setup({ minimised: true, focused: false });
    s.notifier.due([reminder(1), reminder(2)]);
    s.sent.length = 0;
    s.notifier.removed?.([2, 99]);
    expect(s.shown.map((n) => n.closed)).toEqual([false, true]);
    expect(s.sent).toEqual([{ channel: IPC_EVENTS.reminders, payload: { kind: 'removed' } }]);
  });
});

describe('C: nothing runs while the app is closed', () => {
  const root = path.resolve(__dirname, '../..');
  const main = fs.readFileSync(path.join(root, 'electron/main/index.ts'), 'utf8');

  it('quits when the window closes and stops the reminder timer', () => {
    expect(main).toContain("app.on('window-all-closed', () => app.quit())");
    expect(main).toMatch(/will-quit[\s\S]*reminderEngine\?\.stop\(\)/);
  });

  it('never registers a login item, service or scheduled task', () => {
    const sources = ['electron/main', 'electron/services', 'electron/ipc'].flatMap((dir) =>
      fs
        .readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .map((f) => fs.readFileSync(path.join(root, dir, f), 'utf8')),
    );
    for (const source of sources) {
      expect(source).not.toMatch(/setLoginItemSettings|schtasks|powerSaveBlocker|child_process|Tray\b/);
    }
  });
});
