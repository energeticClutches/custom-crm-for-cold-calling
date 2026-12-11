import { NavLink } from 'react-router';
import { cn } from '../../utils/cn';

const TABS = [
  { to: '/reports', label: 'Overview' },
  { to: '/reports/eod', label: 'End of day' },
  { to: '/reports/activity', label: 'Activity records' },
];

export function ReportsTabs() {
  return (
    <nav aria-label="Reports" className="flex gap-1 print:hidden">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
