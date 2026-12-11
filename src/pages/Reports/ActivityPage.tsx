import { useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PAGE_SIZES } from '@shared/constants/lead';
import { INTERACTION_TYPES } from '@shared/constants/reports';
import { isCalendarDate } from '@shared/schemas/lead';
import type { ActivityListQuery } from '@shared/schemas/report';
import type { Interaction } from '@shared/types/reports';
import {
  Button,
  Card,
  DataTable,
  DateField,
  ErrorState,
  LoadingState,
  Pagination,
  SelectField,
  StatusBadge,
  type Column,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api } from '../../services/api';
import { formatDateTime } from '../../utils/format';
import { ReportsTabs } from './ReportsTabs';

function readQuery(params: URLSearchParams): ActivityListQuery {
  const get = (key: string) => params.get(key) ?? '';
  const date = (key: string) => (isCalendarDate(get(key)) ? get(key) : '');
  const size = Number(get('size'));
  return {
    type: INTERACTION_TYPES.find((t) => t === get('type')) ?? '',
    from: date('from'),
    to: date('to'),
    page: Math.max(1, Math.floor(Number(get('page'))) || 1),
    pageSize: PAGE_SIZES.find((s) => s === size) ?? PAGE_SIZES[0],
  };
}

/** Calls, messages, meetings and notes across all leads. Read only. */
export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const paramText = params.toString();
  const query = useMemo(() => readQuery(new URLSearchParams(paramText)), [paramText]);
  const list = useAsync(useCallback(() => api.activities.list(query), [query]));
  const formats = useDateFormats();

  /** Writes changes to the URL. Anything except paging goes back to page 1. */
  const update = (changes: Record<string, string>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (!('page' in changes)) next.delete('page');
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );

  const columns: Column<Interaction>[] = [
    { key: 'at', header: 'Date and time', className: 'whitespace-nowrap', render: (i) => formatDateTime(i.at, formats) },
    { key: 'type', header: 'Type', render: (i) => <StatusBadge status={i.type} /> },
    {
      key: 'contactName',
      header: 'Contact',
      render: (i) => (
        <Link to={`/leads/${i.leadId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
          {i.contactName}
        </Link>
      ),
    },
    { key: 'companyName', header: 'Company' },
    {
      key: 'title',
      header: 'What happened',
      render: (i) => (
        <div className="max-w-md">
          <p className="break-words">{i.title}</p>
          {i.description && <p className="line-clamp-2 text-xs break-words text-slate-500">{i.description}</p>}
        </div>
      ),
    },
  ];

  const filtered = Boolean(query.type || query.from || query.to);
  const data = list.data;

  return (
    <div className="flex flex-col gap-4">
      <ReportsTabs />
      <Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <SelectField
            label="Type"
            placeholder="Any type"
            options={INTERACTION_TYPES}
            value={query.type}
            onChange={(e) => update({ type: e.target.value })}
          />
          <DateField label="From date" value={query.from} onChange={(e) => update({ from: e.target.value })} />
          <DateField label="To date" value={query.to} onChange={(e) => update({ to: e.target.value })} />
        </div>
        {filtered && (
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={() => update({ type: '', from: '', to: '' })}>
              Clear filters
            </Button>
          </div>
        )}
      </Card>
      <Card flush>
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !data ? (
          <LoadingState />
        ) : (
          <>
            <DataTable
              caption="Activity records"
              columns={columns}
              rows={data.items}
              rowKey={(i) => i.id}
              emptyTitle={filtered ? 'No records match' : 'No activity recorded yet'}
              emptyDescription={
                filtered ? 'Try other dates or clear the filters.' : 'Calls, messages, meetings and notes you record appear here.'
              }
            />
            {data.total > 0 && (
              <Pagination
                page={data.page}
                pageSize={query.pageSize}
                total={data.total}
                pageSizes={PAGE_SIZES}
                onPageChange={(page) => update({ page: String(page) })}
                onPageSizeChange={(size) => update({ size: String(size) })}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}
