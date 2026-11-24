import React, { useEffect } from 'react';

export interface PropriedadesJanelaModal {
  titulo: string;
  largo?: boolean;
  aoFechar: () => void;
  acoes?: React.ReactNode;
  children: React.ReactNode;
}

export function JanelaModal({ titulo: titulo, largo: largo = false, aoFechar: aoFechar, acoes: actions, children }: PropriedadesJanelaModal) {
  useEffect(() => {
    const onKeyDown = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') aoFechar();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aoFechar]);

  return (
    <div
      className={`overlay ${largo ? 'wide-dialog' : ''}`.trim()}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
    >
      <section className="dialog" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="dialog-head">
          <h2>{titulo}</h2>
          <button type="button" className="icon-btn" onClick={aoFechar} aria-label="Fechar">
            ×
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </section>
    </div>
  );
}
