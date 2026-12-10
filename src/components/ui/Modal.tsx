import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Prevents closing with Escape or the close button (e.g. while saving). */
  dismissible?: boolean;
  /** Ignores Escape, so one key press cannot throw away what was typed. The close button still works. */
  blockEscape?: boolean;
}

const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' };

/**
 * Modal built on the native <dialog> element: focus is trapped inside, Escape closes
 * it, and focus returns to the opener when it closes. Mark the element that should be
 * focused on opening with `data-autofocus` (React's autoFocus runs too early).
 */
export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  size = 'md',
  dismissible = true,
  blockEscape = false,
}: ModalProps) {
  const escapeCloses = dismissible && !blockEscape;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Chromium lets a page cancel only one close request per user interaction, so a second
  // Escape would close the dialog anyway. Stop Escape before it becomes a close request.
  useEffect(() => {
    if (!open || escapeCloses) return;
    function stopEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') e.preventDefault();
    }
    window.addEventListener('keydown', stopEscape, true);
    return () => window.removeEventListener('keydown', stopEscape, true);
  }, [open, escapeCloses]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (escapeCloses) onClose();
      }}
      onClose={() => {
        // The browser closed the dialog by itself while `open` is still true: tell the
        // parent, or reopen it if it must not be dismissed.
        const dialog = ref.current;
        if (!open || !dialog || dialog.open) return;
        if (escapeCloses) onClose();
        else dialog.showModal();
      }}
      className={cn(
        'm-auto w-full rounded-lg border border-slate-200 bg-surface p-0 text-slate-800 shadow-xl',
        widths[size],
      )}
    >
      {open && (
        <>
          <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 id={titleId} className="text-base font-semibold text-slate-900">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              disabled={!dismissible}
              aria-label="Close"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="px-5 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</footer>}
        </>
      )}
    </dialog>
  );
}
