import React from 'react';
import type { SessaoApi } from '../../types/agenda';
import {
  formatarIntervaloHorario,
  obterNomeCurtoDia,
  obterDuracaoMinutos,
  paraDataIso,
} from '../../lib/date-time';
import { CLASSES_STATUS, ROTULOS_STATUS } from '../../lib/status';

export interface PropriedadesAgendaDiariaMovel {
  datasSemana: Date[];
  dataSelecionada: string;
  aoSelecionarData: (dataIso: string) => void;
  sessoesDoDia: SessaoApi[];
  obterNomePaciente: (idPaciente: string) => string;
  obterNomeProfissional: (idProfissional: string) => string;
  aoSelecionarSessao: (sessao: SessaoApi) => void;
}

export function AgendaDiariaMovel({
  datasSemana: datasSemana,
  dataSelecionada: dataSelecionada,
  aoSelecionarData: aoSelecionarData,
  sessoesDoDia: sessoesDoDia,
  obterNomePaciente: obterNomePaciente,
  obterNomeProfissional: obterNomeProfissional,
  aoSelecionarSessao: aoSelecionarSessao,
}: PropriedadesAgendaDiariaMovel) {
  return (
    <>
      <div className="mobile-days">
        {datasSemana.map((d) => {
          const diaIso = paraDataIso(d);
          return (
            <button
              key={diaIso}
              type="button"
              className={`mobile-day ${dataSelecionada === diaIso ? 'active' : ''}`.trim()}
              onClick={() => aoSelecionarData(diaIso)}
            >
              {obterNomeCurtoDia(d).toUpperCase()}
              <strong>{d.getDate()}</strong>
            </button>
          );
        })}
      </div>

      <div className="mobile-events">
        {sessoesDoDia.length > 0 ? (
          sessoesDoDia.map((sessao) => {
            const duracao = obterDuracaoMinutos(sessao.startsAt, sessao.endsAt);
            return (
              <button
                key={sessao.id}
                type="button"
                className={`mobile-event ${CLASSES_STATUS[sessao.status]}`}
                onClick={() => aoSelecionarSessao(sessao)}
              >
                <time>{formatarIntervaloHorario(sessao.startsAt, sessao.endsAt, sessao.timeZone)}</time>
                <span>
                  <b>
                    {obterNomePaciente(sessao.patientId)}
                    {sessao.seriesId ? ' ↻' : ''}
                  </b>
                  <small>
                    {duracao} min · {obterNomeProfissional(sessao.professionalId)} ·{' '}
                    {ROTULOS_STATUS[sessao.status]}
                  </small>
                </span>
              </button>
            );
          })
        ) : (
          <div className="empty">Nenhum atendimento neste dia.</div>
        )}
      </div>
    </>
  );
}
