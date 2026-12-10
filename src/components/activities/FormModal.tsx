import { useId, useState, type ReactNode } from 'react';
import { Button, Modal, useUnsavedInput, type ModalProps } from '../ui';

/**
 * A form in a dialog. Once something has been entered, Escape does nothing, and closing
 * the dialog or leaving the page asks first. Errors are shown inside the dialog, where
 * notifications cannot reach. Every dialog with typed input uses this.
 */
export function FormModal({
  title,
  submitLabel,
  cancelLabel = 'Cancel',
  dirty,
  saving,
  error,
  onSubmit,
  onClose,
  size = 'lg',
  submitDisabled = false,
  children,
}: {
  title: string;
  submitLabel: string;
  cancelLabel?: string;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
  size?: ModalProps['size'];
  submitDisabled?: boolean;
  children: ReactNode;
}) {
  const formId = useId();
  const [confirming, setConfirming] = useState(false);
  const requestClose = () => (dirty ? setConfirming(true) : onClose());
  useUnsavedInput(dirty, onClose);

  return (
    <Modal
      open
      size={size}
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
              {cancelLabel}
            </Button>
            <Button type="submit" form={formId} loading={saving} disabled={submitDisabled}>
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
