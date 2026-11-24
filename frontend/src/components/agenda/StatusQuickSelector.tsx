import React from 'react';
import type { StatusSessao } from '../../types/agenda';
import { CLASSES_STATUS, ROTULOS_STATUS, ORDEM_STATUS } from '../../lib/status';

export interface PropriedadesSeletorRapidoStatus {
  valor: StatusSessao;
  aoAlterar: (proximoStatus: StatusSessao) => void;
  desabilitado?: boolean;
}

const CLASSES_PONTO: Record<StatusSessao, string> = {
  CONFIRMED: 'dot',
  COMPLETED: 'dot green',
  MISSED: 'dot orange',
  CANCELLED: 'dot red',
};

export function SeletorRapidoStatus({
  valor: valor,
  aoAlterar: aoAlterar,
  desabilitado: disabled = false,
}: PropriedadesSeletorRapidoStatus) {
  return (
    <div className="status-selector-grid" role="radiogroup" aria-label="Status da sessão">
      {ORDEM_STATUS.map((status) => {
        const active = valor === status;
        const classeStatus = CLASSES_STATUS[status];
        return (
          <button
            key={status}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            className={`status-option ${classeStatus} ${active ? 'active' : ''}`.trim()}
            onClick={() => aoAlterar(status)}
          >
            <i className={CLASSES_PONTO[status]} />
            <span>{ROTULOS_STATUS[status]}</span>
          </button>
        );
      })}
    </div>
  );
}
