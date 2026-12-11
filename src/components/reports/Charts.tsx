import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CallsPoint, FollowupPoint, MeetingPoint, StatusCount } from '@shared/types/reports';

/** Categorical colours in a fixed order, checked for colour-blind separation on white. */
const BLUE = '#257de0';
const ORANGE = '#f47230';
const AQUA = '#00b894';
const YELLOW = '#f2a600';

interface Series<T> {
  key: keyof T & string;
  name: string;
  color: string;
}

/**
 * Stacked columns over time. The same numbers are available as a table, so nothing
 * depends on telling colours apart.
 */
function StackedColumns<T extends { label: string; from: string }>({
  data,
  series,
  caption,
  empty,
}: {
  data: T[];
  series: Series<T>[];
  caption: string;
  empty: string;
}) {
  const hasData = data.some((point) => series.some((s) => Number(point[s.key]) > 0));
  if (!hasData) return <p className="py-10 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <div>
      <div role="img" aria-label={caption} className="print:hidden">
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} stroke="#cbd5e1" />
            <YAxis allowDecimals={false} width={32} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ fontSize: 12, borderRadius: 6 }} itemStyle={{ color: '#334155' }} />
            <Legend iconType="square" iconSize={10} formatter={(name) => <span className="text-xs text-slate-600">{name}</span>} />
            {series.map((s) => (
              <Bar
                key={s.key}
                dataKey={(point: T) => Number(point[s.key])}
                name={s.name}
                stackId="all"
                fill={s.color}
                stroke="#ffffff"
                strokeWidth={1}
                maxBarSize={28}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-slate-600">
        <summary className="cursor-pointer text-slate-500 print:hidden">Show as table</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-slate-200">
              <th className="py-1 font-medium">From</th>
              {series.map((s) => (
                <th key={s.key} className="py-1 text-right font-medium">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((point) => (
              <tr key={point.from} className="border-b border-slate-100">
                <td className="py-1">{point.label}</td>
                {series.map((s) => (
                  <td key={s.key} className="py-1 text-right">
                    {String(point[s.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function CallsChart({ data }: { data: CallsPoint[] }) {
  return (
    <StackedColumns
      data={data}
      caption="Calls over time by result"
      empty="No calls in this period."
      series={[
        { key: 'connected', name: 'Successful', color: BLUE },
        { key: 'dnp', name: 'DNP', color: ORANGE },
        { key: 'other', name: 'Other', color: AQUA },
      ]}
    />
  );
}

export function FollowupChart({ data }: { data: FollowupPoint[] }) {
  return (
    <StackedColumns
      data={data}
      caption="Follow-ups by scheduled date, completed and pending"
      empty="No follow-ups scheduled in this period."
      series={[
        { key: 'completed', name: 'Completed', color: BLUE },
        { key: 'pending', name: 'Still pending', color: ORANGE },
      ]}
    />
  );
}

export function MeetingChart({ data }: { data: MeetingPoint[] }) {
  return (
    <StackedColumns
      data={data}
      caption="Meetings by meeting date and outcome"
      empty="No meetings in this period."
      series={[
        { key: 'completed', name: 'Completed', color: BLUE },
        { key: 'open', name: 'Scheduled', color: ORANGE },
        { key: 'noShow', name: 'No show', color: AQUA },
        { key: 'cancelled', name: 'Cancelled', color: YELLOW },
      ]}
    />
  );
}

/** Labelled horizontal bars. A row with a link opens the matching list. */
export function BarList({ items }: { items: { label: string; value: number; note?: string; to?: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const row = (
          <>
            <span className="w-40 shrink-0 truncate text-slate-700">{item.label}</span>
            <span className="h-3 flex-1">
              <span
                className="block h-3 rounded-r"
                style={{ width: `${(item.value / max) * 100}%`, backgroundColor: BLUE, printColorAdjust: 'exact' }}
              />
            </span>
            <span className="w-24 shrink-0 text-right tabular-nums text-slate-900">
              {item.value}
              {item.note && <span className="ml-1 text-xs text-slate-500">{item.note}</span>}
            </span>
          </>
        );
        const layout = 'flex items-center gap-3 rounded px-1 py-1 text-sm';
        return (
          <li key={item.label}>
            {item.to ? (
              <Link to={item.to} className={`${layout} hover:bg-slate-100`}>
                {row}
              </Link>
            ) : (
              <div className={layout}>{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function StatusDistribution({ statuses }: { statuses: StatusCount[] }) {
  if (statuses.length === 0) return <p className="py-10 text-center text-sm text-slate-500">No leads yet.</p>;
  return (
    <BarList
      items={statuses.map((s) => ({
        label: s.status,
        value: s.count,
        to: `/leads?status=${encodeURIComponent(s.status)}`,
      }))}
    />
  );
}
