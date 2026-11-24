import React from 'react';

export interface PropriedadesCabecalhoPagina {
  sobretitulo: string;
  titulo: string;
  subtitulo: string;
  acao?: React.ReactNode;
}

export function CabecalhoPagina({ sobretitulo: sobretitulo, titulo: titulo, subtitulo: subtitulo, acao: action }: PropriedadesCabecalhoPagina) {
  return (
    <div className="heading">
      <div>
        <div className="eyebrow">{sobretitulo}</div>
        <h1>{titulo}</h1>
        <p>{subtitulo}</p>
      </div>
      {action}
    </div>
  );
}
