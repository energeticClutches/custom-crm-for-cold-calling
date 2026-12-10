import { Button, Modal } from '../components/ui';
import { AppInfoList } from '../pages/Settings/AppInfoList';

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="About AI Lead Desk" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      <p className="mb-4 text-sm text-slate-600">
        A personal, offline CRM. All data stays in a local database on this computer.
      </p>
      {open && <AppInfoList />}
    </Modal>
  );
}
