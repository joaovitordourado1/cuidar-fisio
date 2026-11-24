import React from 'react';

export interface PropriedadesCampoFormulario {
  rotulo: string;
  htmlFor?: string;
  larguraTotal?: boolean;
  children: React.ReactNode;
}

export function CampoFormulario({ rotulo: rotulo, htmlFor, larguraTotal: larguraTotal = false, children }: PropriedadesCampoFormulario) {
  return (
    <div className={`field ${larguraTotal ? 'full' : ''}`.trim()}>
      <label htmlFor={htmlFor}>{rotulo}</label>
      {children}
    </div>
  );
}
