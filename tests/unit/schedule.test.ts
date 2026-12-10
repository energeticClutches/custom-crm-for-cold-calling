// Run in a zone with daylight saving so the DST cases mean something on any machine.
process.env.TZ = 'Europe/London';

import { describe, expect, it } from 'vitest';
import { QUICK_SCHEDULES, SNOOZE_OPTIONS } from '../../shared/constants/domain';
import {
  applyQuickChoice,
  dayBoundaries,
  reminderDueAt,
  reminderState,
  scheduleProblem,
} from '../../shared/utils/schedule';

const local = (y: number, m: number, d: number, h = 10, min = 0) => new Date(y, m - 1, d, h, min);

describe('quick schedules and snoozes', () => {
  it('uses calendar months at month ends and in leap years', () => {
    expect(applyQuickChoice(local(2027, 1, 31), '1m')).toEqual(local(2027, 2, 28));
    expect(applyQuickChoice(local(2028, 1, 31), '1m')).toEqual(local(2028, 2, 29));
    expect(applyQuickChoice(local(2026, 12, 31), '2m')).toEqual(local(2027, 2, 28));
    expect(applyQuickChoice(local(2027, 3, 31), '1m')).toEqual(local(2027, 4, 30));
    expect(applyQuickChoice(local(2028, 2, 29), '1m')).toEqual(local(2028, 3, 29));
  });

  it('keeps the wall-clock time across a daylight-saving change for days, weeks and months', () => {
    // UK clocks go forward on 28 March 2027.
    const before = local(2027, 3, 27, 9, 30);
    expect(applyQuickChoice(before, 'tomorrow')).toEqual(local(2027, 3, 28, 9, 30));
    expect(applyQuickChoice(before, '1w')).toEqual(local(2027, 4, 3, 9, 30));
    expect(applyQuickChoice(before, '1m')).toEqual(local(2027, 4, 27, 9, 30));
    // Hours are real elapsed hours.
    const night = new Date('2027-03-28T00:30:00Z'); // 00:30 GMT
    expect(applyQuickChoice(night, '1h').toISOString()).toBe('2027-03-28T01:30:00.000Z'); // 02:30 BST
  });

  it('covers every listed option', () => {
    const from = local(2026, 12, 10);
    for (const choice of [...QUICK_SCHEDULES, ...SNOOZE_OPTIONS]) {
      expect(applyQuickChoice(from, choice).getTime()).toBeGreaterThan(from.getTime());
    }
    expect(applyQuickChoice(from, '10m')).toEqual(local(2026, 12, 10, 10, 10));
    expect(applyQuickChoice(from, '15d')).toEqual(local(2026, 12, 25));
  });
});

describe('schedule checks', () => {
  const now = local(2026, 12, 10);
  it('accepts the future and refuses the past, far future and invalid dates', () => {
    expect(scheduleProblem(local(2026, 12, 10, 11).toISOString(), now)).toBeNull();
    expect(scheduleProblem(new Date(now.getTime() - 30_000).toISOString(), now)).toBeNull(); // form slack
    expect(scheduleProblem(local(2026, 12, 9).toISOString(), now)).toMatch(/future/);
    expect(scheduleProblem(local(2032, 1, 1).toISOString(), now)).toMatch(/within 5 years/);
    expect(scheduleProblem('2026-02-30T10:00:00Z', now)).toMatch(/valid/);
  });
});

describe('reminder state', () => {
  const now = local(2026, 12, 10, 12);
  const r = (status: string, scheduledAt: Date, snoozedUntil: Date | null = null) => ({
    status,
    scheduledAt: scheduledAt.toISOString(),
    snoozedUntil: snoozedUntil?.toISOString() ?? null,
  });

  it('is computed consistently from status and time', () => {
    expect(reminderState(r('Pending', local(2026, 12, 10, 13)), now)).toBe('Upcoming');
    expect(reminderState(r('Pending', local(2026, 12, 10, 9)), now)).toBe('Due');
    expect(reminderState(r('Pending', local(2026, 12, 9, 23)), now)).toBe('Overdue');
    expect(reminderState(r('Snoozed', local(2026, 12, 9), local(2026, 12, 10, 12, 30)), now)).toBe('Snoozed');
    expect(reminderState(r('Snoozed', local(2026, 12, 9), local(2026, 12, 10, 11)), now)).toBe('Due');
    expect(reminderState(r('Completed', local(2026, 12, 9)), now)).toBe('Completed');
    expect(reminderState(r('Cancelled', local(2026, 12, 11)), now)).toBe('Cancelled');
  });

  it('alerts at the snoozed time while snoozed, otherwise at the scheduled time', () => {
    expect(reminderDueAt(r('Snoozed', local(2026, 12, 9), local(2026, 12, 10, 12, 30)))).toBe(
      local(2026, 12, 10, 12, 30).toISOString(),
    );
    expect(reminderDueAt(r('Pending', local(2026, 12, 9)))).toBe(local(2026, 12, 9).toISOString());
  });

  it('day boundaries follow the local calendar on a DST day', () => {
    const b = dayBoundaries(local(2027, 3, 28, 12));
    expect(b.todayStart).toBe('2027-03-28T00:00:00.000Z');
    expect(b.tomorrowStart).toBe('2027-03-28T23:00:00.000Z'); // a 23-hour day
  });
});
