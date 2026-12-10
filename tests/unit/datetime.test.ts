import { describe, expect, it } from 'vitest';
import { isoToLocalInput, localDateTimeToIso, localInputToIso } from '../../src/utils/datetime';

describe('local input <-> UTC ISO conversion', () => {
  it('round-trips a local date-time through UTC storage', () => {
    for (const value of ['2026-12-10T09:30', '2028-02-29T23:59', '2026-01-31T00:00']) {
      const iso = localInputToIso(value);
      expect(iso).toMatch(/Z$/);
      expect(isoToLocalInput(iso)).toBe(value);
    }
  });

  it('matches the JavaScript local-time interpretation', () => {
    expect(localInputToIso('2026-12-10T09:30')).toBe(new Date(2026, 11, 10, 9, 30).toISOString());
  });

  it('combines separate date and time fields', () => {
    expect(localDateTimeToIso('2026-12-10', '09:30')).toBe(localInputToIso('2026-12-10T09:30'));
    expect(localDateTimeToIso('', '09:30')).toBeNull();
    expect(localDateTimeToIso('2026-12-10', '')).toBeNull();
  });

  it('rejects empty and invalid values', () => {
    expect(localInputToIso('')).toBeNull();
    expect(localInputToIso('2026-02-30T10:00')).toBeNull();
    expect(localInputToIso('not a date')).toBeNull();
    expect(isoToLocalInput(null)).toBe('');
    expect(isoToLocalInput('garbage')).toBe('');
  });
});
