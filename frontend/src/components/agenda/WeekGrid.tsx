import React from 'react';
import type { SessaoApi } from '../../types/agenda';
import {
  extrairDataCivilLocal,
  extrairHorarioLocal,
  formatarIntervaloHorario,
  obterNomeCurtoDia,
  obterDuracaoMinutos,
  temSobreposicaoIntervalos,
  completarDoisDigitos,
  paraDataIso,
} from '../../lib/date-time';
import { CLASSES_STATUS } from '../../lib/status';

export interface PropriedadesGradeSemanal {
  datasSemana: Date[];
  hojeIso: string;
  sessoes: SessaoApi[];
  obterNomePaciente: (idPaciente: string) => string;
  obterNomeProfissional: (idProfissional: string) => string;
  aoSelecionarSessao: (sessao: SessaoApi) => void;
}

const HORA_INICIAL = 8;
const HORA_FINAL = 20;
const ALTURA_HORA_PX = 84;
const PX_POR_MINUTO = ALTURA_HORA_PX / 60;
const FAIXAS_HORARIAS = Array.from({ length: HORA_FINAL - HORA_INICIAL }, (_, indice) => HORA_INICIAL + indice);
const ALTURA_TOTAL_GRADE_PX = FAIXAS_HORARIAS.length * ALTURA_HORA_PX;

interface SessaoPosicionada {
  session: SessaoApi;
  topPx: number;
  heightPx: number;
  columnIndex: number;
  totalColumns: number;
}

function interpretarMinutosDesdeInicioGrade(hhmm: string): number {
  const [textoHora, textoMinuto] = hhmm.split(':');
  return (Number(textoHora) - HORA_INICIAL) * 60 + Number(textoMinuto);
}

export function calcularPosicoesDoDia(sessoesDoDia: SessaoApi[]): SessaoPosicionada[] {
  const ordenado = [...sessoesDoDia].sort((a, b) => {
    const cmp = a.startsAt.localeCompare(b.startsAt);
    return cmp !== 0 ? cmp : a.endsAt.localeCompare(b.endsAt);
  });

  // Agrupa sessões que se sobrepõem (ex.: profissionais diferentes ou sessão cancelada + nova)
  const grupos: SessaoApi[][] = [];
  for (const sessao of ordenado) {
    const ultimoGrupo = grupos[grupos.length - 1];
    if (
      !ultimoGrupo ||
      !ultimoGrupo.some((item) =>
        temSobreposicaoIntervalos(item.startsAt, item.endsAt, sessao.startsAt, sessao.endsAt),
      )
    ) {
      grupos.push([sessao]);
    } else {
      ultimoGrupo.push(sessao);
    }
  }

  const posicionado: SessaoPosicionada[] = [];
  for (const grupo of grupos) {
    const fimColunas: string[] = [];
    const atribuicoes: { session: SessaoApi; columnIndex: number }[] = [];

    for (const sessao of grupo) {
      let coluna = fimColunas.findIndex(
        (fimColunaIso) => new Date(fimColunaIso).getTime() <= new Date(sessao.startsAt).getTime(),
      );
      if (coluna === -1) {
        coluna = fimColunas.length;
        fimColunas.push(sessao.endsAt);
      } else {
        fimColunas[coluna] = sessao.endsAt;
      }
      atribuicoes.push({ session: sessao, columnIndex: coluna });
    }

    const totalColunas = Math.max(1, fimColunas.length);
    for (const { session: sessao, columnIndex: indiceColuna } of atribuicoes) {
      const horarioInicio = extrairHorarioLocal(sessao.startsAt, sessao.timeZone);
      const duracaoMin = obterDuracaoMinutos(sessao.startsAt, sessao.endsAt);
      const deslocamentoMinutos = interpretarMinutosDesdeInicioGrade(horarioInicio);
      const minutoInicioLimitado = Math.max(0, Math.min(FAIXAS_HORARIAS.length * 60 - 10, deslocamentoMinutos));
      const topoPx = Math.round(minutoInicioLimitado * PX_POR_MINUTO) + 2;
      const alturaBrutaPx = Math.round(duracaoMin * PX_POR_MINUTO) - 4;
      const alturaPx = Math.max(26, alturaBrutaPx);

      posicionado.push({
        session: sessao,
        topPx: topoPx,
        heightPx: alturaPx,
        columnIndex: indiceColuna,
        totalColumns: totalColunas,
      });
    }
  }

  return posicionado;
}

export function GradeSemanal({
  datasSemana: datasSemana,
  hojeIso: hojeIso,
  sessoes: sessoes,
  obterNomePaciente: obterNomePaciente,
  obterNomeProfissional: obterNomeProfissional,
  aoSelecionarSessao: aoSelecionarSessao,
}: PropriedadesGradeSemanal) {
  const sessoesDoDia = (diaIso: string) =>
    sessoes.filter(
      (sessao) => extrairDataCivilLocal(sessao.startsAt, sessao.timeZone) === diaIso,
    );

  return (
    <div className="grid-scroll">
      <div className="week-grid">
        <div className="day-head" />
        {datasSemana.map((d) => {
          const diaIso = paraDataIso(d);
          return (
            <div key={diaIso} className={`day-head ${diaIso === hojeIso ? 'today' : ''}`.trim()}>
              <strong>{d.getDate()}</strong> {obterNomeCurtoDia(d)}
            </div>
          );
        })}

        {/* Coluna de rótulos de hora */}
        <div className="time-column" style={{ height: ALTURA_TOTAL_GRADE_PX }}>
          {FAIXAS_HORARIAS.map((hora) => {
            const rotuloHora = `${completarDoisDigitos(hora)}:00`;
            return (
              <div
                key={rotuloHora}
                className="time-label"
                style={{ height: ALTURA_HORA_PX }}
              >
                {rotuloHora}
              </div>
            );
          })}
        </div>

        {/* Colunas de cada dia com linha do tempo contínua */}
        {datasSemana.map((d) => {
          const diaIso = paraDataIso(d);
          const itensPosicionados = calcularPosicoesDoDia(sessoesDoDia(diaIso));

          return (
            <div
              key={diaIso}
              className="day-timeline-col"
              style={{ height: ALTURA_TOTAL_GRADE_PX }}
            >
              {FAIXAS_HORARIAS.map((hora) => (
                <div
                  key={`${diaIso}-${hora}`}
                  className="hour-line-cell"
                  style={{ height: ALTURA_HORA_PX }}
                />
              ))}

              {itensPosicionados.map(({ session: sessao, topPx: topoPx, heightPx: alturaPx, columnIndex: indiceColuna, totalColumns: totalColunas }) => {
                const duracaoMin = obterDuracaoMinutos(sessao.startsAt, sessao.endsAt);
                const textoIntervalo = formatarIntervaloHorario(
                  sessao.startsAt,
                  sessao.endsAt,
                  sessao.timeZone,
                );
                const larguraPct = 100 / totalColunas;
                const esquerdaPct = indiceColuna * larguraPct;
                const ehCompacto = alturaPx < 44;

                return (
                  <button
                    key={sessao.id}
                    type="button"
                    className={`event event-timed ${CLASSES_STATUS[sessao.status]} ${ehCompacto ? 'compact' : ''}`.trim()}
                    style={{
                      top: `${topoPx}px`,
                      height: `${alturaPx}px`,
                      left: `calc(${esquerdaPct}% + 4px)`,
                      width: `calc(${larguraPct}% - 8px)`,
                    }}
                    onClick={() => aoSelecionarSessao(sessao)}
                    title={`${obterNomePaciente(sessao.patientId)} · ${textoIntervalo} (${duracaoMin} min) · ${obterNomeProfissional(sessao.professionalId)}`}
                  >
                    <b>
                      {obterNomePaciente(sessao.patientId)}
                      {sessao.seriesId ? ' ↻' : ''}
                    </b>
                    <span>
                      {textoIntervalo} · {duracaoMin}m
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
