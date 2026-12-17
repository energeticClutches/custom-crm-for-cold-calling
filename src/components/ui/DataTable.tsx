import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '../../utils/cn';
import { sortRows, type SortDirection, type SortValue } from '../../utils/sort';
import { EmptyState, LoadingState } from './States';

export interface Column<T> {
  key: string;
  header: string;
  /** Cell content. Defaults to the sort value as text. */
  render?: (row: T) => ReactNode;
  /** Value used for sorting; columns without one are not sortable. */
  sortValue?: (row: T) => SortValue;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export interface SortState {
  key: string;
  direction: SortDirection;
}

export interface DataTableProps<T> {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: ReactNode;
  initialSort?: SortState;
  /**
   * Controlled sorting (for server-side sorted data). When given, rows are shown
   * in the order received and onSortChange is called on header clicks.
   */
  sort?: SortState | null;
  onSortChange?: (sort: SortState) => void;
  onRowClick?: (row: T) => void;
  caption?: string;
  /** Adds a checkbox column. The header checkbox selects the rows shown. */
  selection?: {
    selected: ReadonlySet<string | number>;
    onChange: (selected: Set<string | number>) => void;
    /** Accessible name of a row's checkbox. */
    rowLabel: (row: T) => string;
  };
}

interface DataRowProps<T> {
  row: T;
  id: string | number;
  columns: readonly Column<T>[];
  onRowClick: ((row: T) => void) | undefined;
  /** Present when the table has a checkbox column. */
  selectable: boolean;
  selected: boolean;
  label: string;
  onToggle: (id: string | number, checked: boolean) => void;
}

/**
 * One body row. It is memoised: ticking a checkbox re-renders only the rows whose own
 * values changed, which keeps a page of 1000 rows quick. Callers should keep `columns`
 * and `onRowClick` stable between renders to get that benefit.
 */
const DataRow = memo(function DataRow<T>({ row, id, columns, onRowClick, selectable, selected, label, onToggle }: DataRowProps<T>) {
  return (
    <tr
      onClick={onRowClick ? () => onRowClick(row) : undefined}
      className={cn(
        'border-b border-slate-100 last:border-0',
        onRowClick && 'cursor-pointer hover:bg-slate-50',
        selected && 'bg-brand-50/60',
      )}
    >
      {selectable && (
        // Clicking the checkbox cell selects; it must not also open the row.
        <td className="w-10 px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            aria-label={label}
            checked={selected}
            onChange={(e) => onToggle(id, e.target.checked)}
            className="h-4 w-4 align-middle accent-brand-600"
          />
        </td>
      )}
      {columns.map((col) => (
        <td
          key={col.key}
          className={cn(
            'px-4 py-2.5 text-slate-700',
            col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left',
            col.className,
          )}
        >
          {col.render ? col.render(row) : String(col.sortValue?.(row) ?? '')}
        </td>
      ))}
    </tr>
  );
}) as <T>(props: DataRowProps<T>) => ReactElement;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyTitle = 'Nothing to show',
  emptyDescription,
  initialSort,
  sort: controlledSort,
  onSortChange,
  onRowClick,
  caption,
  selection,
}: DataTableProps<T>) {
  const [localSort, setLocalSort] = useState<SortState | null>(initialSort ?? null);
  const isControlled = controlledSort !== undefined;
  const sort = isControlled ? controlledSort : localSort;

  const sortedRows = useMemo(() => {
    if (isControlled || !sort) return rows;
    const column = columns.find((c) => c.key === sort.key);
    if (!column?.sortValue) return rows;
    return sortRows(rows, column.sortValue, sort.direction);
  }, [rows, columns, sort, isControlled]);

  function toggleSort(key: string) {
    const next: SortState =
      sort?.key === key ? { key, direction: sort.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' };
    if (!isControlled) setLocalSort(next);
    onSortChange?.(next);
  }

  // The latest selection, read by a toggle function that never changes, so rows do not re-render for it.
  const latestSelection = useRef(selection);
  useEffect(() => {
    latestSelection.current = selection;
  });
  const toggle = useCallback((key: string | number, checked: boolean) => {
    const current = latestSelection.current;
    if (!current) return;
    const next = new Set(current.selected);
    if (checked) next.add(key);
    else next.delete(key);
    current.onChange(next);
  }, []);

  if (loading) return <LoadingState />;
  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  const selectedHere = selection ? rows.filter((r) => selection.selected.has(rowKey(r))).length : 0;

  function select(keys: (string | number)[], checked: boolean) {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const key of keys) {
      if (checked) next.add(key);
      else next.delete(key);
    }
    selection.onChange(next);
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80">
            {selection && (
              <th scope="col" className="w-10 px-4 py-2.5 text-left">
                <input
                  type="checkbox"
                  aria-label="Select all rows on this page"
                  checked={selectedHere === rows.length}
                  ref={(el) => {
                    if (el) el.indeterminate = selectedHere > 0 && selectedHere < rows.length;
                  }}
                  onChange={(e) => select(rows.map(rowKey), e.target.checked)}
                  className="h-4 w-4 align-middle accent-brand-600"
                />
              </th>
            )}
            {columns.map((col) => {
              const active = sort?.key === col.key;
              const ariaSort = active ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : undefined;
              const SortIcon = !active ? ArrowUpDown : sort?.direction === 'asc' ? ArrowUp : ArrowDown;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    'px-4 py-2.5 text-xs font-semibold tracking-wide text-slate-500 uppercase',
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left',
                  )}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        'inline-flex items-center gap-1 uppercase hover:text-slate-900',
                        active && 'text-slate-900',
                      )}
                    >
                      {col.header}
                      <SortIcon size={12} aria-hidden="true" className={active ? undefined : 'opacity-40'} />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row) => {
            const key = rowKey(row);
            return (
              <DataRow
                key={key}
                row={row}
                id={key}
                columns={columns}
                onRowClick={onRowClick}
                selectable={selection !== undefined}
                selected={selection?.selected.has(key) ?? false}
                label={selection ? selection.rowLabel(row) : ''}
                onToggle={toggle}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
