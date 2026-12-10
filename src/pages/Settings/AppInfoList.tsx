import { ErrorState, LoadingState } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';

/** Read-only facts about this installation (version, data location, database). */
export function AppInfoList() {
  const { data, error, loading } = useAsync(api.app.getInfo);
  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error ?? 'App information is unavailable.'} />;

  const rows: [string, string][] = [
    ['Version', data.version],
    ['Data folder', data.dataFolder + (data.isCustomDataFolder ? ' (set by AI_LEAD_DESK_DATA_DIR)' : '')],
    ['Database file', data.databasePath],
    ['Database schema', `Version ${data.schemaVersion}`],
    ['SQLite', data.sqliteVersion],
    ['Electron', data.electronVersion],
    ['Build', data.isPackaged ? 'Installed app' : 'Development'],
  ];

  return (
    <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-slate-500">{label}</dt>
          <dd className="break-all text-slate-900 select-text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
