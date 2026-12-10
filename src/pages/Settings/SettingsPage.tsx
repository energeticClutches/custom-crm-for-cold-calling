import { Card, ErrorState, LoadingState, StatusBadge } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';
import { AppInfoList } from './AppInfoList';

const LIST_LABELS = [
  ['lead_statuses', 'Lead statuses'],
  ['lead_sources', 'Lead sources'],
  ['call_outcomes', 'Call outcomes'],
  ['followup_categories', 'Follow-up categories'],
] as const;

export function SettingsPage() {
  const settings = useAsync(api.settings.getAll);
  const values = settings.data;

  return (
    <div className="flex flex-col gap-6">
      <Card title="Application" description="Where your data is stored and what this build contains.">
        <AppInfoList />
      </Card>

      <Card title="Configured lists" description="Values currently used for leads, calls and follow-ups (read-only for now).">
        {settings.loading ? (
          <LoadingState />
        ) : settings.error || !values ? (
          <ErrorState message={settings.error ?? 'Settings could not be loaded.'} />
        ) : (
          <div className="flex flex-col gap-5">
            {LIST_LABELS.map(([key, label]) => (
              <div key={key}>
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {values[key].map((value) => (
                    <StatusBadge key={value} status={value} tone="neutral" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
