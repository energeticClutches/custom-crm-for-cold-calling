import { useCallback, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { FOLLOWUP_VIEWS, PRIORITIES, type FollowupView } from '@shared/constants/domain';
import { PAGE_SIZES } from '@shared/constants/lead';
import type { FollowupListQuery } from '@shared/schemas/followup';
import { useReminderChanges } from '../../components/followups/changes';
import { FollowupFormDialog } from '../../components/followups/FollowupFormDialog';
import { FollowupTable } from '../../components/followups/FollowupTable';
import { Button, Card, ErrorState, LoadingState, Pagination, SelectField } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';
import { cn } from '../../utils/cn';
import { SearchBox } from '../Leads/SearchBox';

const VIEW_LABELS: Record<FollowupView, string> = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  upcoming: 'Upcoming',
  overdue: 'Overdue',
  pending: 'All pending',
  completed: 'Completed',
  all: 'All',
};

const VIEW_EMPTY: Record<FollowupView, string> = {
  today: 'Nothing scheduled for today',
  tomorrow: 'Nothing scheduled for tomorrow',
  upcoming: 'Nothing scheduled after tomorrow',
  overdue: 'Nothing overdue',
  pending: 'Nothing pending',
  completed: 'No completed follow-ups',
  all: 'No follow-ups yet',
};

function readQuery(params: URLSearchParams): FollowupListQuery {
  const get = (key: string) => params.get(key) ?? '';
  const size = Number(get('size'));
  return {
    view: FOLLOWUP_VIEWS.find((v) => v === get('view')) ?? 'today',
    leadId: null,
    search: get('q').slice(0, 200),
    type: get('type').slice(0, 60),
    priority: PRIORITIES.find((p) => p === get('priority')) ?? '',
    page: Math.max(1, Math.floor(Number(get('page'))) || 1),
    pageSize: PAGE_SIZES.find((s) => s === size) ?? PAGE_SIZES[0],
  };
}

export function FollowupsPage() {
  const [params, setParams] = useSearchParams();
  const paramText = params.toString();
  const query = useMemo(() => readQuery(new URLSearchParams(paramText)), [paramText]);
  const list = useAsync(useCallback(() => api.followups.list(query), [query]));
  const types = useAsync(api.followups.typeOptions);
  useReminderChanges(list.reload);
  const [adding, setAdding] = useState(false);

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
  const search = useCallback((value: string) => update({ q: value }), [update]);
  const filtered = Boolean(query.search || query.type || query.priority);
  const data = list.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button icon={<Plus size={15} aria-hidden="true" />} onClick={() => setAdding(true)}>
          Add follow-up
        </Button>
      </div>

      <Card flush>
        <div role="tablist" aria-label="Follow-up views" className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2">
          {FOLLOWUP_VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={view === query.view}
              onClick={() => update({ view })}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
                view === query.view ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-900',
              )}
            >
              {VIEW_LABELS[view]}
              {data && data.counts[view] > 0 && (
                <span className={cn('ml-1.5 rounded-full px-1.5 text-xs', view === 'overdue' ? 'bg-red-100 text-red-700' : 'text-slate-400')}>
                  {data.counts[view]}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 px-5 py-3 md:grid-cols-3">
          <SearchBox label="Search" placeholder="Title, contact or company" value={query.search} onSearch={search} />
          <SelectField
            label="Type"
            placeholder="Any type"
            options={types.data ?? []}
            value={query.type}
            onChange={(e) => update({ type: e.target.value })}
          />
          <SelectField
            label="Priority"
            placeholder="Any priority"
            options={PRIORITIES}
            value={query.priority}
            onChange={(e) => update({ priority: e.target.value })}
          />
        </div>
        {filtered && (
          <div className="px-5 pt-3">
            <Button variant="ghost" size="sm" onClick={() => update({ q: '', type: '', priority: '' })}>
              Clear filters
            </Button>
          </div>
        )}
        {list.error ? (
          <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : !data ? (
          <LoadingState />
        ) : (
          <>
            <FollowupTable
              rows={data.items}
              emptyTitle={filtered ? 'No follow-ups match' : VIEW_EMPTY[query.view]}
              emptyDescription={
                filtered ? 'Try another search or clear the filters.' : 'Add a follow-up here, from a lead, or after logging a call.'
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

      {adding && <FollowupFormDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
