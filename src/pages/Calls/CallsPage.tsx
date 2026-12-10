import { useCallback, useMemo, useState } from 'react';
import { Phone } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CALL_SORT_KEYS } from '@shared/constants/domain';
import { PAGE_SIZES } from '@shared/constants/lead';
import type { CallFilter, CallListQuery } from '@shared/schemas/activity';
import { isCalendarDate } from '@shared/schemas/lead';
import type { CallListItem } from '@shared/types/calls';
import { LogCallDialog } from '../../components/activities/LogCallDialog';
import {
  Button,
  Card,
  DataTable,
  DateField,
  EmptyState,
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
import { SearchBox } from '../Leads/SearchBox';
import { CallDetailsDialog } from './CallDetailsDialog';

/** URL parameter for each filter, so the list looks the same after going back to it. */
const PARAMS: Record<keyof CallFilter, string> = {
  contact: 'q',
  companyId: 'company',
  outcome: 'outcome',
  leadStatus: 'status',
  from: 'from',
  to: 'to',
  connected: 'connected',
};

function readQuery(params: URLSearchParams): CallListQuery {
  const get = (key: string) => params.get(key) ?? '';
  const date = (key: string) => (isCalendarDate(get(key)) ? get(key) : '');
  const companyId = Number(get('company'));
  const size = Number(get('size'));
  const key = CALL_SORT_KEYS.find((k) => k === get('sort')) ?? 'at';
  return {
    filter: {
      contact: get('q').slice(0, 200),
      companyId: Number.isInteger(companyId) && companyId > 0 ? companyId : null,
      outcome: get('outcome'),
      leadStatus: get('status'),
      from: date('from'),
      to: date('to'),
      ...(get('connected') === '1' && { connected: true }),
    },
    sort: { key, direction: get('dir') === 'asc' || (get('dir') === '' && key !== 'at') ? 'asc' : 'desc' },
    page: Math.max(1, Math.floor(Number(get('page'))) || 1),
    pageSize: PAGE_SIZES.find((s) => s === size) ?? PAGE_SIZES[0],
  };
}

export function CallsPage() {
  const [params, setParams] = useSearchParams();
  const paramText = params.toString();
  const query = useMemo(() => readQuery(new URLSearchParams(paramText)), [paramText]);
  const { filter, sort } = query;

  const list = useAsync(useCallback(() => api.calls.list(query), [query]));
  const options = useAsync(api.calls.filterOptions);
  const formats = useDateFormats();
  const navigate = useNavigate();
  const [logging, setLogging] = useState(false);
  const [viewing, setViewing] = useState<CallListItem | null>(null);

  /** Writes changes to the URL. Anything except paging goes back to page 1. */
  const update = useCallback(
    (changes: Record<string, string>) => {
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
    },
    [setParams],
  );
  const setFilter = (key: keyof CallFilter, value: string) => update({ [PARAMS[key]]: value });
  const searchContact = useCallback((value: string) => update({ q: value }), [update]);

  const filtered = Object.values(filter).some((value) => value !== '' && value !== null);
  const clearFilters = () => update(Object.fromEntries(Object.values(PARAMS).map((p) => [p, ''])));

  const columns: Column<CallListItem>[] = [
    {
      key: 'at',
      header: 'Date and time',
      sortValue: (c) => c.at,
      // A button, so the call can be opened from the keyboard.
      render: (c) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setViewing(c);
          }}
          className="text-left whitespace-nowrap hover:text-brand-700 hover:underline"
        >
          {formatDateTime(c.at, formats)}
        </button>
      ),
    },
    {
      key: 'contactName',
      header: 'Contact',
      sortValue: (c) => c.contactName,
      render: (c) => (
        <span className="flex items-center gap-2">
          <Link
            to={`/leads/${c.leadId}`}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-slate-900 hover:text-brand-700 hover:underline"
          >
            {c.contactName}
          </Link>
          {c.leadArchived && <StatusBadge status="Archived" />}
        </span>
      ),
    },
    { key: 'companyName', header: 'Company', sortValue: (c) => c.companyName },
    { key: 'outcome', header: 'Outcome', sortValue: (c) => c.outcome, render: (c) => <StatusBadge status={c.outcome} /> },
    {
      key: 'notes',
      header: 'Notes',
      render: (c) => (
        <div className="flex max-w-xs flex-col items-start gap-1">
          <span className="line-clamp-2 break-words">{c.notes || c.prospectResponse || c.nextAction}</span>
          {c.followupRequired && <StatusBadge status="Follow-up needed" />}
        </div>
      ),
    },
    {
      key: 'leadStatus',
      header: 'Lead status',
      sortValue: (c) => c.leadStatus,
      render: (c) => <StatusBadge status={c.leadStatus} />,
    },
  ];

  const data = list.data;
  const noCallsAtAll = data?.total === 0 && !filtered;
  const logButton = (
    <Button icon={<Phone size={15} aria-hidden="true" />} onClick={() => setLogging(true)}>
      Log call
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">{logButton}</div>

      <Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <SearchBox label="Contact" placeholder="Name, phone or email" value={filter.contact} onSearch={searchContact} />
          <SelectField
            label="Company"
            placeholder="Any company"
            options={(options.data?.companies ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
            value={filter.companyId === null ? '' : String(filter.companyId)}
            onChange={(e) => setFilter('companyId', e.target.value)}
          />
          <SelectField
            label="Outcome"
            placeholder="Any outcome"
            options={options.data?.outcomes ?? []}
            value={filter.outcome}
            onChange={(e) => setFilter('outcome', e.target.value)}
          />
          <SelectField
            label="Lead status"
            placeholder="Any status"
            options={options.data?.leadStatuses ?? []}
            value={filter.leadStatus}
            onChange={(e) => setFilter('leadStatus', e.target.value)}
          />
          <DateField label="From date" value={filter.from} onChange={(e) => setFilter('from', e.target.value)} />
          <DateField label="To date" value={filter.to} onChange={(e) => setFilter('to', e.target.value)} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={filter.connected ?? false}
              onChange={(e) => setFilter('connected', e.target.checked ? '1' : '')}
            />
            Successful connections only
          </label>
        </div>
        {filtered && (
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={clearFilters}>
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
        ) : noCallsAtAll ? (
          <EmptyState
            title="No calls recorded yet"
            description="Every call attempt you log is kept here, including the ones nobody answered."
          />
        ) : (
          <>
            <DataTable
              caption="Calls"
              columns={columns}
              rows={data.items}
              rowKey={(c) => c.id}
              emptyTitle="No calls match"
              emptyDescription="Try other dates or clear the filters."
              sort={sort}
              onSortChange={(next) => update({ sort: next.key, dir: next.direction })}
              onRowClick={setViewing}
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

      {logging && (
        <LogCallDialog
          onClose={() => setLogging(false)}
          onSaved={() => {
            list.reload();
            options.reload();
          }}
        />
      )}
      {viewing && (
        <CallDetailsDialog
          call={viewing}
          formats={formats}
          onClose={() => setViewing(null)}
          onOpenLead={() => navigate(`/leads/${viewing.leadId}`)}
        />
      )}
    </div>
  );
}
