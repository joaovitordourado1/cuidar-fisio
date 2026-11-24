import React from 'react';

export interface PropriedadesPainel {
  titulo?: string;
  subtitulo?: string;
  acoes?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function Painel({ titulo: titulo, subtitulo: subtitulo, acoes: actions, className = '', children }: PropriedadesPainel) {
  return (
    <section className={`panel ${className}`.trim()}>
      {(titulo || subtitulo || actions) && (
        <div className="panel-head">
          <div>
            {titulo && <h2 className="panel-title">{titulo}</h2>}
            {subtitulo && <div className="panel-sub">{subtitulo}</div>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
