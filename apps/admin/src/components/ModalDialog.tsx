'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Portal } from './Portal';

let openDialogs = 0;
let previousOverflow = '';

type ModalDialogProps = {
  label: string;
  onClose: () => void;
  onEscape?: () => void;
  children: ReactNode;
};

function DialogSurface({ label, onClose, onEscape, children }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (openDialogs++ === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    // Native modality makes the background inert, including for stacked dialogs.
    dialog.showModal();
    (dialog.querySelector<HTMLElement>('[data-dialog-initial-focus]') ?? dialog).focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (--openDialogs === 0) document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      aria-modal="true"
      tabIndex={-1}
      className="fixed inset-0 z-50 m-0 h-full w-full max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0 text-inherit backdrop:bg-transparent"
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const dialog = event.currentTarget;
        const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
          'a[href], button, input, select, textarea, summary, [tabindex]',
        )).filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls.at(-1);
        if (!first || !last) {
          event.preventDefault();
          dialog.focus();
        } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
          event.preventDefault();
          first.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        (onEscape ?? onClose)();
      }}
    >
      {children}
    </dialog>
  );
}

export function ModalDialog(props: ModalDialogProps) {
  return <Portal><DialogSurface {...props} /></Portal>;
}
