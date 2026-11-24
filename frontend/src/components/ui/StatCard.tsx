import React from 'react';

export interface PropriedadesCartaoIndicador {
  rotulo: string;
  valor: string | number;
  legenda: string;
  icon: string;
}

export function CartaoIndicador({ rotulo: rotulo, valor: valor, legenda: legenda, icon }: PropriedadesCartaoIndicador) {
  return (
    <div className="stat">
      <div className="stat-top">
        {rotulo}
        <span className="stat-icon">{icon}</span>
      </div>
      <strong>{valor}</strong>
      <small>{legenda}</small>
    </div>
  );
}
