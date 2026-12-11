import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { MAX_SUMMARY_LENGTH, REPORT_METRICS } from '@shared/constants/reports';
import { isCalendarDate } from '@shared/schemas/lead';
import type { EodTask } from '@shared/types/reports';
import { dayKey, periodRange } from '@shared/utils/periods';
import { eodText, periodTitle } from '@shared/utils/report-text';
import { useReminderChanges } from '../../components/followups/changes';
import {
  Button,
  Card,
  ConfirmDialog,
  DateField,
  ErrorState,
  LoadingState,
  TextAreaField,
  useToast,
  useUnsavedInput,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { formatDateTime, type DateFormats } from '../../utils/format';
import { ReportActions } from './ReportActions';
import { ReportsTabs } from './ReportsTabs';

function Tasks({ tasks, formats, empty }: { tasks: EodTask[]; formats: DateFormats; empty: string }) {
  if (tasks.length === 0) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {tasks.map((t) => (
        <li key={`${t.kind}-${t.id}`} className="flex flex-wrap justify-between gap-x-3 py-1.5 text-sm">
          <span className="min-w-0 break-words">
            <span className="text-slate-500">{t.kind}: </span>
            <span className="font-medium text-slate-900">{t.title}</span>
            {' · '}
            <Link to={`/leads/${t.leadId}`} className="hover:text-brand-700 hover:underline">
              {[t.contactName, t.companyName].filter(Boolean).join(', ')}
            </Link>
          </span>
          <span className="text-slate-500">{formatDateTime(t.at, formats)}</span>
        </li>
      ))}
    </ul>
  );
}

export function EodPage() {
  const [params, setParams] = useSearchParams();
  const today = dayKey(new Date());
  const requested = params.get('date') ?? '';
  const date = isCalendarDate(requested) && requested <= today ? requested : today;
  const formats = useDateFormats();
  const toast = useToast();

  const eod = useAsync(useCallback(() => api.reports.eodGet(date), [date]));
  useReminderChanges(eod.reload);
  const data = eod.data?.date === date ? eod.data : null;

  // What the user has typed, if it differs from the saved (or generated) summary.
  const [draft, setDraft] = useState<{ date: string; text: string } | null>(null);
  const [leavingFor, setLeavingFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const base = data ? (data.saved?.summary ?? data.generatedSummary) : '';
  const text = draft?.date === date ? draft.text : base;
  const dirty = data !== null && text !== base;
  useUnsavedInput(dirty);

  function showDate(next: string) {
    setDraft(null);
    setLeavingFor(null);
    setParams({ date: next }, { replace: true });
  }
  /** Changing the day stays on this page, so it has to ask about unsaved text itself. */
  function changeDate(next: string) {
    if (!isCalendarDate(next) || next > today || next === date) return;
    if (dirty) setLeavingFor(next);
    else showDate(next);
  }

  async function save() {
    setSaving(true);
    try {
      await api.reports.eodSave({ date, summary: text });
      // Saved text is trimmed; matching it keeps the page from looking unsaved.
      setDraft({ date, text: text.trim() });
      eod.reload();
      toast.success('Summary saved', 'Your records were not changed.');
    } catch (err) {
      toast.error('Summary was not saved', errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReportsTabs />
        <ReportActions
          disabled={!data}
          text={() => (data ? eodText(data, text, formats) : '')}
          onExport={(format) => api.reports.eodExport({ date, summary: text, format })}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <DateField label="Report date" value={date} max={today} onChange={(e) => changeDate(e.target.value)} />
        <Button variant="secondary" onClick={() => changeDate(today)} disabled={date === today}>
          Today
        </Button>
        <Button variant="secondary" onClick={() => changeDate(periodRange('yesterday', new Date()).from)}>
          Yesterday
        </Button>
      </div>

      {eod.error ? (
        <ErrorState message={eod.error} action={<Button onClick={eod.reload}>Try again</Button>} />
      ) : !data ? (
        <LoadingState />
      ) : (
        <>
          <h2 className="text-base font-semibold text-slate-900">
            End of day report: {periodTitle({ from: date, to: date }, formats)}
          </h2>

          <Card title="Summary">
            <div className="print:hidden">
              <TextAreaField
                label="Summary text"
                hint="Edit freely. Saving this text never changes your leads, calls or follow-ups."
                rows={9}
                maxLength={MAX_SUMMARY_LENGTH}
                value={text}
                onChange={(e) => setDraft({ date, text: e.target.value })}
              />
              {data.saved?.countsChanged && (
                <p className="mt-2 text-xs text-amber-800">
                  The figures have changed since you saved this summary. &quot;Use generated text&quot; writes it again from the
                  current figures.
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button onClick={save} loading={saving} disabled={!dirty && data.saved !== null}>
                  Save summary
                </Button>
                <Button
                  variant="secondary"
                  disabled={text === data.generatedSummary}
                  onClick={() => setDraft({ date, text: data.generatedSummary })}
                >
                  Use generated text
                </Button>
                <span className="text-xs text-slate-500">
                  {dirty
                    ? 'Not saved yet'
                    : data.saved
                      ? `Saved ${formatDateTime(data.saved.savedAt, formats)}`
                      : 'Written from your records; not saved'}
                </span>
              </div>
            </div>
            <p className="hidden text-sm whitespace-pre-wrap print:block">{text}</p>
          </Card>

          <Card title="Activity counts">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
              {REPORT_METRICS.map((m) => (
                <div key={m.key} className="flex justify-between gap-2">
                  <dt className="text-slate-600">{m.label}</dt>
                  <dd className="font-medium tabular-nums text-slate-900">{data.metrics[m.key]}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card
            title={`Pending activities (${data.pending.length})`}
            description="Follow-ups and meetings due by the end of this day that are still open now"
          >
            <Tasks tasks={data.pending} formats={formats} empty="Nothing is pending." />
          </Card>

          <Card
            title={`Upcoming follow-ups (${data.upcomingTotal})`}
            description={
              data.upcomingTotal > data.upcoming.length ? `The next ${data.upcoming.length} are listed` : 'Scheduled after this day'
            }
          >
            <Tasks tasks={data.upcoming} formats={formats} empty="No follow-ups scheduled after this day." />
          </Card>
        </>
      )}

      <ConfirmDialog
        open={leavingFor !== null}
        title="Discard what you have entered?"
        message="The summary has not been saved. Changing the date throws it away."
        confirmLabel="Discard and change date"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => leavingFor && showDate(leavingFor)}
        onCancel={() => setLeavingFor(null)}
      />
    </div>
  );
}
