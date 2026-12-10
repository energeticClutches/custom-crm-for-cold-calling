import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { REMINDER_TABS, type ReminderTab } from '@shared/constants/domain';
import { ReminderBrowser } from '../../components/followups/ReminderBrowser';
import { ReminderFormDialog } from '../../components/followups/ReminderFormDialog';
import { Button, Card } from '../../components/ui';

/** All reminders: Due, Missed, Upcoming, Completed, Cancelled and All, with their actions. */
export function RemindersPage() {
  const [params, setParams] = useSearchParams();
  const tab = REMINDER_TABS.find((t) => t === params.get('tab')) ?? 'due';
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Reminders alert while the app is open or minimised. Ones that fall due while it is closed are shown as missed
          when you open it again.
        </p>
        <Button icon={<Plus size={15} aria-hidden="true" />} onClick={() => setAdding(true)}>
          Add reminder
        </Button>
      </div>
      <Card flush>
        <ReminderBrowser
          tabs={REMINDER_TABS}
          tab={tab}
          onTabChange={(next: ReminderTab) => setParams({ tab: next }, { replace: true })}
        />
      </Card>
      {adding && <ReminderFormDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
