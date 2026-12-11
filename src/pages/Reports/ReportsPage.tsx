import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { REPORT_METRICS, REPORT_PERIOD_LABELS, REPORT_PERIODS } from '@shared/constants/reports';
import { isCalendarDate } from '@shared/schemas/lead';
import { reportRangeSchema } from '@shared/schemas/report';
import { dayKey, periodRange } from '@shared/utils/periods';
import { periodText, periodTitle } from '@shared/utils/report-text';
import { BarList, CallsChart, FollowupChart, MeetingChart, StatusDistribution } from '../../components/reports/Charts';
import { Button, Card, DateField, ErrorState, LoadingState, StatCard } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api } from '../../services/api';
import { cn } from '../../utils/cn';
import { ReportActions } from './ReportActions';
import { ReportsTabs } from './ReportsTabs';

const UNIT_LABELS = { day: 'by day', week: 'by week', month: 'by month' };

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const period = REPORT_PERIODS.find((p) => p === params.get('period')) ?? 'today';
  const formats = useDateFormats();

  const today = dayKey(new Date());
  const typed = (key: string) => {
    const value = params.get(key) ?? '';
    return isCalendarDate(value) ? value : today;
  };
  const { from, to } = period === 'custom' ? { from: typed('from'), to: typed('to') } : periodRange(period, new Date());
  const checked = reportRangeSchema.safeParse({ from, to });
  const problem = checked.success ? null : (checked.error.issues[0]?.message ?? 'Choose other dates.');

  const report = useAsync(
    useCallback(() => (problem ? Promise.resolve(null) : api.reports.get({ from, to })), [from, to, problem]),
  );
  // While new dates load, the old figures must not appear under them.
  const data = report.data?.range.from === from && report.data.range.to === to ? report.data : null;

  const update = (changes: Record<string, string>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(changes)) next.set(key, value);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReportsTabs />
        <ReportActions
          disabled={!data}
          text={() => (data ? periodText(data.range, data.metrics, formats) : '')}
          onExport={(format) => api.reports.export({ from, to, format })}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
          {REPORT_PERIODS.map((p) => (
            <Button
              key={p}
              size="sm"
              variant="secondary"
              aria-pressed={p === period}
              className={cn(p === period && 'border-brand-600 bg-brand-50 text-brand-700')}
              onClick={() => update(p === 'custom' ? { period: p, from, to } : { period: p })}
            >
              {REPORT_PERIOD_LABELS[p]}
            </Button>
          ))}
        </div>
        {period === 'custom' && (
          <>
            <DateField label="From date" value={from} onChange={(e) => e.target.value && update({ from: e.target.value })} />
            <DateField label="To date" value={to} onChange={(e) => e.target.value && update({ to: e.target.value })} />
          </>
        )}
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      ) : report.error ? (
        <ErrorState message={report.error} action={<Button onClick={report.reload}>Try again</Button>} />
      ) : !data ? (
        <LoadingState />
      ) : (
        <>
          <h2 className="text-sm font-semibold text-slate-900">Activity report: {periodTitle(data.range, formats)}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {REPORT_METRICS.map((m) => (
              <StatCard key={m.key} label={m.label} value={data.metrics[m.key]} />
            ))}
          </div>
          <details className="text-sm text-slate-600 print:hidden">
            <summary className="cursor-pointer font-medium text-slate-700">How these are counted</summary>
            <dl className="mt-2 flex flex-col gap-1.5">
              {REPORT_METRICS.map((m) => (
                <div key={m.key}>
                  <dt className="inline font-medium text-slate-800">{m.label}: </dt>
                  <dd className="inline">{m.rule}</dd>
                </div>
              ))}
            </dl>
          </details>

          <div className="grid gap-4 lg:grid-cols-2 print:hidden">
            <Card title="Calls over time" description={`Calls ${UNIT_LABELS[data.unit]}`}>
              <CallsChart data={data.calls} />
            </Card>
            <Card title="Follow-up completion" description={`Follow-ups by the date they were scheduled for, ${UNIT_LABELS[data.unit]}`}>
              <FollowupChart data={data.followups} />
            </Card>
            <Card title="Meeting activity" description={`Meetings by meeting date, ${UNIT_LABELS[data.unit]}`}>
              <MeetingChart data={data.meetings} />
            </Card>
            <Card title="Lead status distribution" description="Active leads as of now, whatever period is chosen">
              <StatusDistribution statuses={data.statuses} />
            </Card>
            <Card
              title="Conversion"
              description="How many active leads have reached each step, as of now. Percentages are of all active leads."
              className="lg:col-span-2"
            >
              <BarList items={data.conversion.map((s) => ({ label: s.label, value: s.count, note: `${s.percent}%` }))} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
