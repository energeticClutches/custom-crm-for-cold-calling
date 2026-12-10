export type SortDirection = 'asc' | 'desc';
export type SortValue = string | number | Date | boolean | null | undefined;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Compares two table cell values. Empty values (null, undefined, '') always sort last,
 * whatever the direction, so blank columns never push real data off the first page.
 */
export function compareValues(a: SortValue, b: SortValue, direction: SortDirection): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  let result: number;
  if (a instanceof Date && b instanceof Date) {
    result = a.getTime() - b.getTime();
  } else if (typeof a === 'number' && typeof b === 'number') {
    result = a - b;
  } else if (typeof a === 'boolean' && typeof b === 'boolean') {
    result = Number(a) - Number(b);
  } else {
    result = collator.compare(String(a), String(b));
  }
  return direction === 'asc' ? result : -result;
}

/** Stable sort that returns a new array. */
export function sortRows<T>(rows: readonly T[], getValue: (row: T) => SortValue, direction: SortDirection): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => compareValues(getValue(x.row), getValue(y.row), direction) || x.index - y.index)
    .map((x) => x.row);
}
