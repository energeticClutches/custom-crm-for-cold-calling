import type { CallListItem } from '@shared/types/calls';
import { Button, Modal } from '../../components/ui';
import { formatDateTime, type DateFormats } from '../../utils/format';
import { Details } from '../LeadDetails/Details';

/** Everything recorded about one call. Calls are history, so there is nothing to edit. */
export function CallDetailsDialog({
  call,
  formats,
  onClose,
  onOpenLead,
}: {
  call: CallListItem;
  formats: DateFormats;
  onClose: () => void;
  onOpenLead: () => void;
}) {
  return (
    <Modal
      open
      size="lg"
      title={`Call to ${call.contactName}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" data-autofocus onClick={onClose}>
            Close
          </Button>
          <Button onClick={onOpenLead}>Open lead</Button>
        </>
      }
    >
      <Details
        rows={[
          ['Date and time', formatDateTime(call.at, formats)],
          ['Outcome', call.outcome],
          ['Company', call.companyName],
          ['Notes', call.notes],
          ['Prospect response', call.prospectResponse],
          ['Interest level', call.interestLevel],
          ['Next action', call.nextAction],
          ['Follow-up needed', call.followupRequired ? 'Yes' : 'No'],
        ]}
      />
    </Modal>
  );
}
