import { describe, expect, it } from 'vitest';
import { compareValues, sortRows } from '../../src/utils/sort';

describe('compareValues', () => {
  it('sorts numbers numerically and strings naturally, case-insensitive', () => {
    expect(compareValues(2, 10, 'asc')).toBeLessThan(0);
    expect(compareValues('item 2', 'item 10', 'asc')).toBeLessThan(0);
    expect(compareValues('apple', 'Banana', 'asc')).toBeLessThan(0);
    expect(compareValues('apple', 'Banana', 'desc')).toBeGreaterThan(0);
  });

  it('sorts dates and booleans', () => {
    expect(compareValues(new Date('2026-01-01'), new Date('2026-02-01'), 'asc')).toBeLessThan(0);
    expect(compareValues(false, true, 'asc')).toBeLessThan(0);
  });

  it('always puts empty values last, in both directions', () => {
    for (const dir of ['asc', 'desc'] as const) {
      expect(compareValues(null, 'a', dir)).toBeGreaterThan(0);
      expect(compareValues('', 'a', dir)).toBeGreaterThan(0);
      expect(compareValues('a', undefined, dir)).toBeLessThan(0);
      expect(compareValues(null, undefined, dir)).toBe(0);
    }
  });
});

describe('sortRows', () => {
  it('is stable and does not mutate the input', () => {
    const rows = [
      { id: 1, status: 'New' },
      { id: 2, status: 'Contacted' },
      { id: 3, status: 'New' },
      { id: 4, status: null },
    ];
    const copy = [...rows];
    const sorted = sortRows(rows, (r) => r.status, 'asc');
    expect(sorted.map((r) => r.id)).toEqual([2, 1, 3, 4]);
    expect(sortRows(rows, (r) => r.status, 'desc').map((r) => r.id)).toEqual([1, 3, 2, 4]);
    expect(rows).toEqual(copy);
  });
});
