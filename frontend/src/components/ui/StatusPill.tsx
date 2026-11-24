import React from 'react';
import type { StatusSessao } from '../../types/agenda';
import { ROTULOS_STATUS } from '../../lib/status';

export interface PropriedadesIndicadorStatus {
  status?: StatusSessao;
  rotulo?: string;
  tom?: 'default' | 'blue' | 'amber' | 'red';
}

export function IndicadorStatus({ status, rotulo: rotulo, tom: tom }: PropriedadesIndicadorStatus) {
  const rotuloResolvido = rotulo ?? (status ? ROTULOS_STATUS[status] : '');
  const tomResolvido =
    tom ??
    (status === 'CANCELLED'
      ? 'red'
      : status === 'MISSED'
        ? 'amber'
        : status === 'COMPLETED'
          ? 'default'
          : 'blue');
  const className =
    tomResolvido === 'red'
      ? 'pill red'
      : tomResolvido === 'amber'
        ? 'pill amber'
        : tomResolvido === 'blue'
          ? 'pill blue'
          : 'pill';
  return <span className={className}>{rotuloResolvido}</span>;
}
