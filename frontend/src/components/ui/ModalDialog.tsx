import React, { useEffect } from 'react';

export interface ModalDialogProps {
  title: string;
  wide?: boolean;
  onClose: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function ModalDialog({ title: title, wide: wide = false, onClose: onClose, actions: actions, children }: ModalDialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className={`overlay ${wide ? 'wide-dialog' : ''}`.trim()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="dialog-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </section>
    </div>
  );
}
