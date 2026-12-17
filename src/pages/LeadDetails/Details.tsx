import type { ReactNode } from 'react';
import { toWebUrl } from '../../utils/format';

/** For a date that has not happened yet: an empty value there would read as missing data. */
export const NOT_SET = <span className="text-slate-400">Not set</span>;

/** Label and value pairs. An empty value stays blank; pass `NOT_SET` where blank would be unclear. */
export function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-slate-500">{label}</dt>
          <dd className="min-h-5 break-words whitespace-pre-line text-slate-900 select-text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Opens in the default browser. Text that is not a web address stays plain text. */
export function WebLink({ value }: { value: string }) {
  const url = toWebUrl(value);
  if (!url) return <>{value}</>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="break-all text-brand-700 hover:underline">
      {value}
    </a>
  );
}
