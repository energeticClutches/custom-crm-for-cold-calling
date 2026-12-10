import {
  BarChart3,
  Bell,
  CalendarClock,
  CalendarDays,
  FileText,
  LayoutDashboard,
  PhoneCall,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  /** Title shown in the top bar. */
  title: string;
  icon: LucideIcon;
}

/** Sidebar order from the product specification. */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', title: 'Dashboard', icon: LayoutDashboard },
  { path: '/leads', label: 'My Leads', title: 'My Leads', icon: Users },
  { path: '/calls', label: 'Calls', title: 'Calls', icon: PhoneCall },
  { path: '/followups', label: 'Follow-ups', title: 'Follow-ups', icon: CalendarClock },
  { path: '/reminders', label: 'Reminders', title: 'Reminders', icon: Bell },
  { path: '/meetings', label: 'Meetings', title: 'Meetings', icon: CalendarDays },
  { path: '/templates', label: 'Templates', title: 'Templates', icon: FileText },
  { path: '/reports', label: 'Reports', title: 'Reports', icon: BarChart3 },
  { path: '/settings', label: 'Settings', title: 'Settings', icon: Settings },
];

export function titleForPath(pathname: string): string {
  const item = NAV_ITEMS.find((n) => pathname === n.path || pathname.startsWith(`${n.path}/`));
  return item?.title ?? 'AI Lead Desk';
}
