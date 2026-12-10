import { useId, useState, type ReactNode } from 'react';
import { Button, Modal } from '../ui';

/**
 * A form in a dialog. Once something has been entered, Escape does nothing and closing
 * asks first. Errors are shown inside the dialog, where notifications cannot reach.
 */
export function FormModal({
  title,
  submitLabel,
  dirty,
  saving,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel: string;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const formId = useId();
  const [confirming, setConfirming] = useState(false);
  const requestClose = () => (dirty ? setConfirming(true) : onClose());

  return (
    <Modal
      open
      size="lg"
      title={title}
      onClose={requestClose}
      dismissible={!saving}
      blockEscape={dirty}
      footer={
        confirming ? (
          <>
            <p className="mr-auto self-center text-sm text-slate-700">Discard what you have entered?</p>
            <Button variant="secondary" autoFocus onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
            <Button variant="danger" onClick={onClose}>
              Discard
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={requestClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={saving}>
              {submitLabel}
            </Button>
          </>
        )
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {children}
      </form>
    </Modal>
  );
}
