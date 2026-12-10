import { describe, expect, it } from 'vitest';
import { daysInRange, periodRange, splitRange, utcRange } from '../../shared/utils/periods';

describe('report periods', () => {
  it('uses local calendar days, with weeks starting on Monday', () => {
    const sunday = new Date(2026, 11, 13, 23, 59);
    expect(periodRange('today', sunday)).toEqual({ from: '2026-12-13', to: '2026-12-13' });
    expect(periodRange('week', sunday)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(periodRange('yesterday', new Date(2026, 0, 1, 0, 0))).toEqual({ from: '2025-12-31', to: '2025-12-31' });
    expect(periodRange('month', new Date(2028, 1, 10))).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('runs from local midnight to local midnight', () => {
    expect(utcRange({ from: '2026-03-29', to: '2026-03-29' })).toEqual({
      start: new Date(2026, 2, 29).toISOString(),
      end: new Date(2026, 2, 30).toISOString(),
    });
  });

  it('splits a range into columns that cover each day exactly once', () => {
    for (const range of [
      { from: '2026-12-10', to: '2026-12-10' },
      { from: '2026-10-15', to: '2026-12-10' },
      { from: '2025-02-11', to: '2026-12-10' },
    ]) {
      const { buckets } = splitRange(range);
      expect(buckets[0]?.from).toBe(range.from);
      expect(buckets.at(-1)?.to).toBe(range.to);
      expect(buckets.reduce((n, b) => n + daysInRange(b), 0)).toBe(daysInRange(range));
    }
  });
});
