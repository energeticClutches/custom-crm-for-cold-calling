import { useState, type ReactNode } from 'react';
import { Pagination } from '../../../components/ui';

const PAGE_SIZE = 25;

/** A plain table that shows long lists of file rows one page at a time. */
export function PagedRows<T>({
  caption,
  headers,
  rows,
  renderRow,
}: {
  caption: string;
  headers: string[];
  rows: readonly T[];
  renderRow: (row: T) => ReactNode;
}) {
  const [wanted, setPage] = useState(1);
  const page = Math.min(wanted, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {headers.map((h) => (
                <th key={h} scope="col" className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_td]:px-4 [&_td]:py-2 [&_td]:align-top [&_tr]:border-b [&_tr]:border-slate-100">
            {rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(renderRow)}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />}
    </>
  );
}
