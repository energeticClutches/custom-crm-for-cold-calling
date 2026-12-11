import type { ReactNode } from 'react';
import {
  AlarmClock,
  CalendarClock,
  CalendarDays,
  Link2,
  Mail,
  Phone,
  PhoneCall,
  PhoneMissed,
  Sparkles,
  ThumbsUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { DASHBOARD_CHART_DAYS, DNP_OUTCOME, INTERESTED_STATUS, NEW_STATUS, REPORT_METRICS } from '@shared/constants/reports';
import type { FollowupItem } from '@shared/types/followups';
import { useReminderChanges } from '../../components/followups/changes';
import { CallsChart, StatusDistribution } from '../../components/reports/Charts';
import { Button, Card, ErrorState, LoadingState, StatCard, StatusBadge } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api } from '../../services/api';
import { formatDateTime, type DateFormats } from '../../utils/format';

const linkStyle = 'text-xs font-medium text-brand-700 hover:underline';

/** One line of a dashboard list: what, who and when. */
function Row({ title, leadId, who, when, badge }: { title: string; leadId: number | null; who: string; when: string; badge?: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-900">{title}</p>
        <p className="truncate text-xs text-slate-500">
          {leadId !== null && (
            <>
              <Link to={`/leads/${leadId}`} className="hover:text-brand-700 hover:underline">
                {who}
              </Link>
              {' · '}
            </>
          )}
          {when}
        </p>
      </div>
      {badge}
    </li>
  );
}

function List({ title, to, linkLabel, empty, count, children }: {
  title: string;
  to: string;
  linkLabel: string;
  empty: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <Card
      title={title}
      actions={
        <Link to={to} className={linkStyle}>
          {linkLabel}
        </Link>
      }
    >
      {count === 0 ? <p className="text-sm text-slate-500">{empty}</p> : <ul className="divide-y divide-slate-100">{children}</ul>}
    </Card>
  );
}

const followupRow = (f: FollowupItem, formats: DateFormats) => (
  <Row
    key={f.id}
    title={f.title}
    leadId={f.leadId}
    who={f.contactName}
    when={formatDateTime(f.scheduledAt, formats)}
    badge={<StatusBadge status={f.overdue ? 'Overdue' : f.status} />}
  />
);

export function DashboardPage() {
  const dashboard = useAsync(api.dashboard.get);
  useReminderChanges(dashboard.reload);
  const formats = useDateFormats();
  const navigate = useNavigate();
  const data = dashboard.data;

  if (dashboard.error) {
    return <ErrorState message={dashboard.error} action={<Button onClick={dashboard.reload}>Try again</Button>} />;
  }
  if (!data) return <LoadingState />;

  const day = `from=${data.today}&to=${data.today}`;
  const c = data.cards;
  const cards = [
    { label: 'Total assigned leads', value: c.totalLeads, hint: 'Not archived', to: '/leads', icon: Users },
    { label: 'New leads', value: c.newLeads, hint: `Status "${NEW_STATUS}"`, to: `/leads?status=${NEW_STATUS}`, icon: Sparkles },
    { label: 'Contacted leads', value: c.contactedLeads, hint: 'Contacted at least once', to: '/leads?contacted=1', icon: UserCheck },
    {
      label: 'Interested leads',
      value: c.interestedLeads,
      hint: `Status "${INTERESTED_STATUS}"`,
      to: `/leads?status=${INTERESTED_STATUS}`,
      icon: ThumbsUp,
    },
    { label: 'Calls today', value: c.callsToday, hint: 'Today', to: `/calls?${day}`, icon: Phone },
    { label: 'Successful connections', value: c.connectedToday, hint: 'Today', to: `/calls?${day}&connected=1`, icon: PhoneCall },
    { label: 'DNP calls', value: c.dnpToday, hint: 'Today', to: `/calls?${day}&outcome=${DNP_OUTCOME}`, icon: PhoneMissed },
    { label: 'Emails recorded', value: c.emailsToday, hint: 'Today', to: `/reports/activity?type=Email&${day}`, icon: Mail },
    { label: 'LinkedIn activities', value: c.linkedinToday, hint: 'Today', to: `/reports/activity?type=LinkedIn&${day}`, icon: Link2 },
    { label: 'Pending follow-ups', value: c.pendingFollowups, hint: 'Including overdue', to: '/followups?view=pending', icon: CalendarClock },
    { label: 'Overdue follow-ups', value: c.overdueFollowups, hint: 'Time has passed', to: '/followups?view=overdue', icon: AlarmClock },
    { label: 'Meetings scheduled', value: c.scheduledMeetings, hint: 'Still to be held', to: '/meetings?view=upcoming', icon: CalendarDays },
  ];
  const overdueCount = data.overdueFollowups.length + data.overdueReminders.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {cards.map(({ label, value, hint, to, icon: Icon }) => (
          <StatCard
            key={label}
            label={label}
            value={value}
            hint={hint}
            icon={<Icon size={16} aria-hidden="true" />}
            onClick={() => navigate(to)}
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Today's activity"
          actions={
            <Link to="/reports/eod" className={linkStyle}>
              End-of-day report
            </Link>
          }
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
            {REPORT_METRICS.map((m) => (
              <div key={m.key} className="flex justify-between gap-2">
                <dt className="text-slate-600">{m.label}</dt>
                <dd className="font-medium tabular-nums text-slate-900">{data.todayMetrics[m.key]}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <List
          title="Today's follow-ups"
          to="/followups?view=today"
          linkLabel="View all"
          empty="Nothing scheduled for today."
          count={data.todayFollowups.length}
        >
          {data.todayFollowups.map((f) => followupRow(f, formats))}
        </List>
        <List
          title="Upcoming meetings"
          to="/meetings?view=upcoming"
          linkLabel="View all"
          empty="No upcoming meetings."
          count={data.upcomingMeetings.length}
        >
          {data.upcomingMeetings.map((m) => (
            <Row
              key={m.id}
              title={m.title}
              leadId={m.leadId}
              who={m.contactName}
              when={formatDateTime(m.at, formats)}
              badge={<StatusBadge status={m.status} />}
            />
          ))}
        </List>
        <List
          title="Overdue tasks"
          to={data.overdueFollowups.length === 0 && data.overdueReminders.length > 0 ? '/reminders?tab=due' : '/followups?view=overdue'}
          linkLabel="View all"
          empty="Nothing is overdue."
          count={overdueCount}
        >
          {data.overdueFollowups.map((f) => followupRow(f, formats))}
          {data.overdueReminders.map((r) => (
            <Row
              key={`reminder-${r.id}`}
              title={r.title}
              leadId={r.leadId}
              who={r.contactName}
              when={formatDateTime(r.dueAt, formats)}
              badge={
                <Link to={`/reminders?tab=${r.missed ? 'missed' : 'due'}`} className={linkStyle}>
                  {r.missed ? 'Missed reminder' : 'Due reminder'}
                </Link>
              }
            />
          ))}
        </List>
        <Card title="Calling performance" description={`Calls in the last ${DASHBOARD_CHART_DAYS} days`}>
          <CallsChart data={data.calls} />
        </Card>
        <Card title="Lead status distribution" description="Active leads. Select a status to see them.">
          <StatusDistribution statuses={data.statuses} />
        </Card>
      </div>

      <List
        title="Recent interactions"
        to="/reports/activity"
        linkLabel="View all"
        empty="No calls, messages, meetings or notes recorded yet."
        count={data.recent.length}
      >
        {data.recent.map((i) => (
          <Row
            key={i.id}
            title={i.title}
            leadId={i.leadId}
            who={i.contactName}
            when={formatDateTime(i.at, formats)}
            badge={<StatusBadge status={i.type} />}
          />
        ))}
      </List>
    </div>
  );
}
