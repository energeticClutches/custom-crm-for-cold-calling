import { useMemo, useState, type ReactNode } from 'react';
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
}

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

  if (loading) return <LoadingState />;
  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80">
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
          {sortedRows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'border-b border-slate-100 last:border-0',
                onRowClick && 'cursor-pointer hover:bg-slate-50',
              )}
            >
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
          ))}
        </tbody>
      </table>
    </div>
  );
}
