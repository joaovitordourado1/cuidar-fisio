import React, { useEffect, useRef, useState } from 'react';

export interface ModalDialogProps {
  title: string;
  wide?: boolean;
  onClose: () => void;
  actions?: React.ReactNode | ((requestClose: () => void, requestDiscard: (action: () => void) => void) => React.ReactNode);
  dirty?: boolean;
  busy?: boolean;
  children: React.ReactNode;
}

const focusableSelector = [
  'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'a[href]', '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableWithin(element: HTMLElement): HTMLElement[] {
  return Array.from(element.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((item) => !item.closest('[hidden], [inert], [aria-hidden="true"]'));
}

export function ModalDialog({ title, wide = false, onClose, actions, dirty = false, busy = false, children }: ModalDialogProps) {
  const [confirming, setConfirming] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const confirmation = useRef<HTMLElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const previousDialogFocus = useRef<HTMLElement | null>(null);
  const pendingDiscard = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  const dirtyRef = useRef(dirty);
  const busyRef = useRef(busy);
  const confirmingRef = useRef(confirming);
  onCloseRef.current = onClose;
  dirtyRef.current = dirty;
  busyRef.current = busy;
  confirmingRef.current = confirming;

  const requestDiscard = (action: () => void) => {
    if (busyRef.current || confirmingRef.current) return;
    if (dirtyRef.current) {
      previousDialogFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      pendingDiscard.current = action;
      confirmingRef.current = true;
      setConfirming(true);
    } else {
      action();
    }
  };
  const requestClose = () => requestDiscard(() => onCloseRef.current());
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  const continueEditing = () => {
    pendingDiscard.current = null;
    confirmingRef.current = false;
    setConfirming(false);
  };
  const continueEditingRef = useRef(continueEditing);
  continueEditingRef.current = continueEditing;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const initial = dialog.current?.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])')
      ?? (dialog.current ? focusableWithin(dialog.current)[0] : null)
      ?? dialog.current;
    initial?.focus();

    const activeSurface = () => {
      if (!overlay.current || overlay.current.closest('[hidden], [inert]')) return null;
      return confirmingRef.current ? confirmation.current : dialog.current;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const surface = activeSurface();
      if (!surface) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (confirmingRef.current) continueEditingRef.current();
        else requestCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusableWithin(surface);
      if (!elements.length) { event.preventDefault(); surface.focus(); return; }
      const index = elements.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); elements[elements.length - 1].focus(); }
      else if (!event.shiftKey && (index < 0 || index === elements.length - 1)) { event.preventDefault(); elements[0].focus(); }
    };
    const onFocusIn = (event: FocusEvent) => {
      const surface = activeSurface();
      if (!surface || surface.contains(event.target as Node)) return;
      (focusableWithin(surface)[0] ?? surface).focus();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn);
      if (previous?.isConnected && !previous.closest('[hidden], [inert]')) previous.focus();
    };
  }, []);

  useEffect(() => {
    if (confirming) continueButton.current?.focus();
    else if (previousDialogFocus.current) {
      const target = previousDialogFocus.current.isConnected ? previousDialogFocus.current : dialog.current && focusableWithin(dialog.current)[0];
      target?.focus();
      previousDialogFocus.current = null;
    }
  }, [confirming]);

  return (
    <div
      ref={overlay}
      className={`overlay ${wide ? 'wide-dialog' : ''}`.trim()}
      onClick={(event) => { if (event.target === event.currentTarget) requestClose(); }}
    >
      <section ref={dialog} hidden={confirming} className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="dialog-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={requestClose} disabled={busy} aria-label="Fechar">×</button>
        </div>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-actions">{typeof actions === 'function' ? actions(requestClose, requestDiscard) : actions}</div>}
      </section>
      {confirming && (
        <section ref={confirmation} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-title" aria-describedby="discard-description" tabIndex={-1}>
          <div className="dialog-head"><h2 id="discard-title">Descartar alterações?</h2></div>
          <div className="dialog-body"><p id="discard-description">As alterações ainda não foram salvas.</p></div>
          <div className="dialog-actions">
            <button ref={continueButton} type="button" className="btn" onClick={continueEditing}>Continuar editando</button>
            <button type="button" className="btn danger" onClick={() => {
              const action = pendingDiscard.current;
              pendingDiscard.current = null;
              confirmingRef.current = false;
              setConfirming(false);
              action?.();
            }}>Descartar alterações</button>
          </div>
        </section>
      )}
    </div>
  );
}
