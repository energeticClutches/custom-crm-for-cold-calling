import { NavLink } from 'react-router';
import { cn } from '../../utils/cn';

const TABS = [
  { to: '/leads', label: 'Leads' },
  { to: '/leads/companies', label: 'Companies' },
  { to: '/leads/uploads', label: 'Uploads' },
];

/** Switches between the lists in the My Leads section. */
export function LeadsTabs() {
  return (
    <nav aria-label="Leads, companies and uploads" className="flex gap-1">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
