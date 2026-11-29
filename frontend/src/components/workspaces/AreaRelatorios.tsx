import React, { useEffect, useMemo, useState } from 'react';
import type {
  ItemCatalogoProfissional,
  Perfil,
  ResumoMensalOperacionalApi,
  ResumoSemanalOperacionalApi,
  SessaoApi,
} from '../../types/agenda';
import type { PacienteDemonstrativo } from '../../types/demonstracao';
import {
  extrairDataCivilLocal,
  formatarDataLegivel,
  obterDatasSemana,
  interpretarDataCivil,
  paraDataIso,
} from '../../lib/date-time';
import { ROTULOS_STATUS } from '../../lib/status';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { CartaoIndicador } from '../ui/StatCard';
import { IndicadorStatus } from '../ui/StatusPill';

export interface PropriedadesAreaRelatorios {
  sessions: SessaoApi[];
  patients: PacienteDemonstrativo[];
  professionals: ItemCatalogoProfissional[];
  userRole: Perfil;
  currentUserId: string;
  selectedWeekDate: string;
  onLoadWeeklySummary?: (
    weekDate: string,
    professionalId?: string,
  ) => Promise<ResumoSemanalOperacionalApi>;
  onLoadMonthlySummary?: (
    month: string,
    professionalId?: string,
  ) => Promise<ResumoMensalOperacionalApi>;
}

export function AreaRelatorios({
  sessions: sessoes,
  patients: pacientes,
  professionals: profissionais,
  userRole: perfilUsuario,
  currentUserId: idUsuarioAtual,
  selectedWeekDate: dataSemanaInicial,
  onLoadWeeklySummary,
  onLoadMonthlySummary,
}: PropriedadesAreaRelatorios) {
  const [dataSemana, definirDataSemana] = useState(dataSemanaInicial);
  const [mesReferencia, definirMesReferencia] = useState(() =>
    dataSemanaInicial.slice(0, 7),
  );
  const [filtroProfissional, definirFiltroProfissional] = useState<string>('');
  const [resumoSemanalApi, definirResumoSemanalApi] =
    useState<ResumoSemanalOperacionalApi | null>(null);
  const [resumoMensalApi, definirResumoMensalApi] =
    useState<ResumoMensalOperacionalApi | null>(null);
  const [carregando, definirCarregando] = useState(false);

  useEffect(() => {
    let ativo = true;
    const idProFiltro =
      perfilUsuario === 'PARTNER' ? undefined : filtroProfissional || undefined;

    if (onLoadWeeklySummary || onLoadMonthlySummary) {
      definirCarregando(true);
      Promise.all([
        onLoadWeeklySummary
          ? onLoadWeeklySummary(dataSemana, idProFiltro).catch(() => null)
          : Promise.resolve(null),
        onLoadMonthlySummary
          ? onLoadMonthlySummary(mesReferencia, idProFiltro).catch(() => null)
          : Promise.resolve(null),
      ])
        .then(([semanal, mensal]) => {
          if (!ativo) return;
          if (semanal) definirResumoSemanalApi(semanal);
          if (mensal) definirResumoMensalApi(mensal);
        })
        .finally(() => {
          if (ativo) definirCarregando(false);
        });
    }
    return () => {
      ativo = false;
    };
  }, [
    dataSemana,
    mesReferencia,
    filtroProfissional,
    perfilUsuario,
    onLoadWeeklySummary,
    onLoadMonthlySummary,
  ]);

  const resumoSemanalCalculado = useMemo((): ResumoSemanalOperacionalApi => {
    if (resumoSemanalApi) return resumoSemanalApi;

    const datas = obterDatasSemana(interpretarDataCivil(dataSemana));
    const inicioSemana = paraDataIso(datas[0]);
    const fimSemana = paraDataIso(datas[4]);
    const idEfetivo =
      perfilUsuario === 'PARTNER' ? idUsuarioAtual : filtroProfissional || null;

    const sessoesSemana = sessoes.filter((s) => {
      if (idEfetivo && s.professionalId !== idEfetivo) return false;
      const dataCivil = extrairDataCivilLocal(s.startsAt, s.timeZone);
      return dataCivil >= inicioSemana && dataCivil <= fimSemana;
    });

    const mapaPacientes = new Map(pacientes.map((p) => [p.id, p.name]));
    const ausentesMap = new Map<
      string,
      { patientId: string; patientName: string; missedCount: number; cancelledCount: number }
    >();

    for (const s of sessoesSemana) {
      if (s.status !== 'MISSED' && s.status !== 'CANCELLED') continue;
      const atual = ausentesMap.get(s.patientId) || {
        patientId: s.patientId,
        patientName: mapaPacientes.get(s.patientId) || 'Paciente',
        missedCount: 0,
        cancelledCount: 0,
      };
      if (s.status === 'MISSED') atual.missedCount += 1;
      else atual.cancelledCount += 1;
      ausentesMap.set(s.patientId, atual);
    }

    return {
      weekStart: inicioSemana,
      weekEnd: fimSemana,
      timeZone: 'America/Fortaleza',
      scope: { role: perfilUsuario, professionalId: idEfetivo },
      totals: {
        completed: sessoesSemana.filter((s) => s.status === 'COMPLETED').length,
        missed: sessoesSemana.filter((s) => s.status === 'MISSED').length,
        cancelled: sessoesSemana.filter((s) => s.status === 'CANCELLED').length,
        confirmed: sessoesSemana.filter((s) => s.status === 'CONFIRMED').length,
        totalScheduled: sessoesSemana.length,
      },
      absentPatients: Array.from(ausentesMap.values()),
    };
  }, [resumoSemanalApi, dataSemana, perfilUsuario, idUsuarioAtual, filtroProfissional, sessoes, pacientes]);

  const resumoMensalCalculado = useMemo((): ResumoMensalOperacionalApi => {
    if (resumoMensalApi) return resumoMensalApi;

    const idEfetivo =
      perfilUsuario === 'PARTNER' ? idUsuarioAtual : filtroProfissional || null;
    const sessoesMes = sessoes.filter((s) => {
      if (idEfetivo && s.professionalId !== idEfetivo) return false;
      const dataCivil = extrairDataCivilLocal(s.startsAt, s.timeZone);
      return dataCivil.startsWith(mesReferencia);
    });

    return {
      month: mesReferencia,
      timeZone: 'America/Fortaleza',
      scope: { role: perfilUsuario, professionalId: idEfetivo },
      totals: {
        completed: sessoesMes.filter((s) => s.status === 'COMPLETED').length,
        missed: sessoesMes.filter((s) => s.status === 'MISSED').length,
        cancelled: sessoesMes.filter((s) => s.status === 'CANCELLED').length,
        confirmed: sessoesMes.filter((s) => s.status === 'CONFIRMED').length,
        totalScheduled: sessoesMes.length,
      },
    };
  }, [resumoMensalApi, mesReferencia, perfilUsuario, idUsuarioAtual, filtroProfissional, sessoes]);

  return (
    <>
      <CabecalhoPagina
        sobretitulo="Acompanhe de perto"
        titulo="Relatórios operacionais"
        subtitulo={
          perfilUsuario === 'PARTNER'
            ? 'Consulte seus totais semanais e mensais de atendimentos (sem dados financeiros).'
            : 'Resumo semanal de realizados, faltas e desmarcações e indicadores do mês.'
        }
        acao={<Botao onClick={() => window.print()}>↓ Imprimir / salvar PDF</Botao>}
      />

      <div className="filterbar">
        <div className="field">
          <label htmlFor="report-week">Semana de referência</label>
          <input
            id="report-week"
            type="date"
            value={dataSemana}
            onChange={(e) => {
              if (e.target.value) {
                definirResumoSemanalApi(null);
                definirDataSemana(e.target.value);
              }
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="report-month">Mês de referência</label>
          <input
            id="report-month"
            type="month"
            value={mesReferencia}
            onChange={(e) => {
              if (e.target.value) {
                definirResumoMensalApi(null);
                definirMesReferencia(e.target.value);
              }
            }}
          />
        </div>

        {perfilUsuario === 'ADMIN' && (
          <div className="field">
            <label htmlFor="report-pro">Profissional</label>
            <select
              id="report-pro"
              value={filtroProfissional}
              onChange={(e) => {
                definirResumoSemanalApi(null);
                definirResumoMensalApi(null);
                definirFiltroProfissional(e.target.value);
              }}
            >
              <option value="">Todas as profissionais</option>
              {profissionais.map((pro) => (
                <option key={pro.id} value={pro.id}>
                  {pro.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="stats">
        <CartaoIndicador
          rotulo="Realizados (semana)"
          valor={resumoSemanalCalculado.totals.completed}
          legenda={`${formatarDataLegivel(resumoSemanalCalculado.weekStart)} a ${formatarDataLegivel(resumoSemanalCalculado.weekEnd)}`}
          icon="✓"
        />
        <CartaoIndicador
          rotulo="Faltas (semana)"
          valor={resumoSemanalCalculado.totals.missed}
          legenda="sem comparecimento"
          icon="◷"
        />
        <CartaoIndicador
          rotulo="Desmarcações (semana)"
          valor={resumoSemanalCalculado.totals.cancelled}
          legenda="horários liberados"
          icon="×"
        />
        <CartaoIndicador
          rotulo="Total no mês"
          valor={resumoMensalCalculado.totals.completed}
          legenda={`realizados em ${resumoMensalCalculado.month}`}
          icon="▥"
        />
      </div>

      <div className="section-grid">
        <Painel
          titulo="Resumo semanal"
          subtitulo={`${formatarDataLegivel(resumoSemanalCalculado.weekStart)} a ${formatarDataLegivel(resumoSemanalCalculado.weekEnd)}${carregando ? ' · Atualizando...' : ''}`}
        >
          <div className="simple-list">
            <div className="list-row">
              <div className="grow">
                <b>{ROTULOS_STATUS.COMPLETED}</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoSemanalCalculado.totals.completed)}
                tom="default"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{ROTULOS_STATUS.MISSED}</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoSemanalCalculado.totals.missed)}
                tom="amber"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{ROTULOS_STATUS.CANCELLED}</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoSemanalCalculado.totals.cancelled)}
                tom="red"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{ROTULOS_STATUS.CONFIRMED}</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoSemanalCalculado.totals.confirmed)}
                tom="blue"
              />
            </div>
          </div>
        </Painel>

        <Painel
          titulo={`Totais do mês (${resumoMensalCalculado.month})`}
          subtitulo={
            perfilUsuario === 'PARTNER'
              ? 'Sua produção física mensal (sem informações financeiras)'
              : 'Consolidado mensal de atendimentos'
          }
        >
          <div className="simple-list">
            <div className="list-row">
              <div className="grow">
                <b>Atendimentos realizados</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoMensalCalculado.totals.completed)}
                tom="default"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Faltas registradas</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoMensalCalculado.totals.missed)}
                tom="amber"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Desmarcações prévias</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoMensalCalculado.totals.cancelled)}
                tom="red"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Agendados / confirmados</b>
              </div>
              <IndicadorStatus
                rotulo={String(resumoMensalCalculado.totals.confirmed)}
                tom="blue"
              />
            </div>
          </div>
        </Painel>
      </div>

      <div style={{ marginTop: 16 }}>
        <Painel
          titulo="Pacientes com faltas ou desmarcações na semana"
          subtitulo="Acompanhamento de ausências no período semanal selecionado"
        >
          <div className="simple-list">
            {resumoSemanalCalculado.absentPatients.length > 0 ? (
              resumoSemanalCalculado.absentPatients.map((item) => (
                <div key={item.patientId} className="list-row">
                  <div className="grow">
                    <b>{item.patientName}</b>
                  </div>
                  {item.missedCount > 0 && (
                    <IndicadorStatus
                      rotulo={`${item.missedCount} falta(s)`}
                      tom="amber"
                    />
                  )}
                  {item.cancelledCount > 0 && (
                    <IndicadorStatus
                      rotulo={`${item.cancelledCount} desmarcação(ões)`}
                      tom="red"
                    />
                  )}
                </div>
              ))
            ) : (
              <div className="empty">Nenhuma falta ou desmarcação registrada nesta semana.</div>
            )}
          </div>
        </Painel>
      </div>
    </>
  );
}
