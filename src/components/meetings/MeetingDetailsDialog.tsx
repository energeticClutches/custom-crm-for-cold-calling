import { Link } from 'react-router';
import type { MeetingItem } from '@shared/types/meetings';
import { useDateFormats } from '../../hooks/useDateFormats';
import { Details, WebLink } from '../../pages/LeadDetails/Details';
import { formatDateTime } from '../../utils/format';
import { Button, Modal, StatusBadge } from '../ui';

/** Everything about one meeting. */
export function MeetingDetailsDialog({
  meeting: m,
  onClose,
  onEdit,
}: {
  meeting: MeetingItem;
  onClose: () => void;
  onEdit: () => void;
}) {
  const formats = useDateFormats();
  return (
    <Modal
      open
      size="lg"
      title={m.title}
      onClose={onClose}
      footer={
        <>
          {!m.leadArchived && (
            <Button variant="secondary" onClick={onEdit}>
              Edit
            </Button>
          )}
          <Button data-autofocus onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <Details
        rows={[
          [
            'Contact',
            <Link key="lead" to={`/leads/${m.leadId}`} onClick={onClose} className="text-brand-700 hover:underline">
              {m.contactName}
            </Link>,
          ],
          ['Company', m.companyName],
          ['Date and time', formatDateTime(m.at, formats)],
          ['Status', <StatusBadge key="status" status={m.status} />],
          ['Platform', m.platform],
          ['Meeting link', m.link && <WebLink value={m.link} />],
          ['Purpose', m.purpose],
          ['Notes', m.notes],
          ['Reminder', m.reminder ? formatDateTime(m.reminder.dueAt, formats) : 'None'],
        ]}
      />
    </Modal>
  );
}
