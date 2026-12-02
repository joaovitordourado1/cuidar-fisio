import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isClinicManager } from '../../lib/roles';
import type {
  ProfessionalCatalogItem,
  Role,
  ApiMonthlyOperationalSummary,
  ApiWeeklyOperationalSummary,
  ApiSession,
} from '../../types/agenda';
import type { DemoPatient } from '../../types/demo';
import {
  extractLocalCivilDate,
  formatHumanDate,
  getWeekDates,
  parseCivilDate,
  toIsoDate,
} from '../../lib/date-time';
import { STATUS_LABELS } from '../../lib/status';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { StatusPill } from '../ui/StatusPill';

export interface ReportsWorkspaceProps {
  sessions: ApiSession[];
  patients: DemoPatient[];
  professionals: ProfessionalCatalogItem[];
  userRole: Role;
  currentUserId: string;
  selectedWeekDate: string;
  onLoadWeeklySummary?: (
    weekDate: string,
    professionalId?: string,
  ) => Promise<ApiWeeklyOperationalSummary>;
  onLoadMonthlySummary?: (
    month: string,
    professionalId?: string,
  ) => Promise<ApiMonthlyOperationalSummary>;
}

export function ReportsWorkspace({
  sessions: sessions,
  patients: patients,
  professionals: professionals,
  userRole: roleUser,
  currentUserId: idUserCurrent,
  selectedWeekDate: dataWeekInitial,
  onLoadWeeklySummary,
  onLoadMonthlySummary,
}: ReportsWorkspaceProps) {
  const [weekDate, setDataWeek] = useState(dataWeekInitial);
  const [referenceMonth, setMonthReference] = useState(() =>
    dataWeekInitial.slice(0, 7),
  );
  const [professionalFilter, setFilterProfessional] = useState<string>('');
  const [summaryWeeklyApi, setSummaryWeeklyApi] =
    useState<ApiWeeklyOperationalSummary | null>(null);
  const [summaryMonthlyApi, setSummaryMonthlyApi] =
    useState<ApiMonthlyOperationalSummary | null>(null);
  const connected = Boolean(onLoadWeeklySummary || onLoadMonthlySummary);
  const [loadingWeekly, setLoadingWeekly] = useState(Boolean(onLoadWeeklySummary));
  const [loadingMonthly, setLoadingMonthly] = useState(Boolean(onLoadMonthlySummary));
  const [errorWeekly, setErrorWeekly] = useState(connected && !onLoadWeeklySummary);
  const [errorMonthly, setErrorMonthly] = useState(connected && !onLoadMonthlySummary);
  const [retryWeekly, setRetryWeekly] = useState(0);
  const [retryMonthly, setRetryMonthly] = useState(0);
  const weeklyGeneration = useRef(0);
  const monthlyGeneration = useRef(0);

  useEffect(() => {
    let isActive = true;
    const generation = ++weeklyGeneration.current;
    const filterId =
      roleUser === 'PARTNER' ? undefined : professionalFilter || undefined;

    if (!onLoadWeeklySummary) {
      setSummaryWeeklyApi(null); setLoadingWeekly(false); setErrorWeekly(connected);
      return;
    }
    setLoadingWeekly(true);
    setErrorWeekly(false);
    setSummaryWeeklyApi(null);
    onLoadWeeklySummary(weekDate, filterId)
      .then((weekly) => { if (isActive && generation === weeklyGeneration.current) setSummaryWeeklyApi(weekly); })
      .catch(() => { if (isActive && generation === weeklyGeneration.current) setErrorWeekly(true); })
      .finally(() => { if (isActive && generation === weeklyGeneration.current) setLoadingWeekly(false); });
    return () => {
      isActive = false;
    };
  }, [weekDate, professionalFilter, roleUser, onLoadWeeklySummary, retryWeekly, connected]);

  useEffect(() => {
    let isActive = true;
    const generation = ++monthlyGeneration.current;
    const filterId = roleUser === 'PARTNER' ? undefined : professionalFilter || undefined;
    if (!onLoadMonthlySummary) {
      setSummaryMonthlyApi(null); setLoadingMonthly(false); setErrorMonthly(connected);
      return;
    }
    setLoadingMonthly(true);
    setErrorMonthly(false);
    setSummaryMonthlyApi(null);
    onLoadMonthlySummary(referenceMonth, filterId)
      .then((monthly) => { if (isActive && generation === monthlyGeneration.current) setSummaryMonthlyApi(monthly); })
      .catch(() => { if (isActive && generation === monthlyGeneration.current) setErrorMonthly(true); })
      .finally(() => { if (isActive && generation === monthlyGeneration.current) setLoadingMonthly(false); });
    return () => { isActive = false; };
  }, [referenceMonth, professionalFilter, roleUser, onLoadMonthlySummary, retryMonthly, connected]);

  const summaryWeeklyComputed = useMemo((): ApiWeeklyOperationalSummary | null => {
    if (connected) return null;
    const dates = getWeekDates(parseCivilDate(weekDate));
    const startWeek = toIsoDate(dates[0]);
    const endWeek = toIsoDate(dates[6]);
    const effectiveId =
      roleUser === 'PARTNER' ? idUserCurrent : professionalFilter || null;

    const weekSessions = sessions.filter((s) => {
      if (effectiveId && s.professionalId !== effectiveId) return false;
      const civilDate = extractLocalCivilDate(s.startsAt, s.timeZone);
      return civilDate >= startWeek && civilDate <= endWeek;
    });

    const patientMap = new Map(patients.map((p) => [p.id, p.name]));
    const absentMap = new Map<
      string,
      { patientId: string; patientName: string; missedCount: number; cancelledCount: number }
    >();

    for (const s of weekSessions) {
      if (s.status !== 'MISSED' && s.status !== 'CANCELLED') continue;
      const current = absentMap.get(s.patientId) || {
        patientId: s.patientId,
        patientName: patientMap.get(s.patientId) || 'Paciente',
        missedCount: 0,
        cancelledCount: 0,
      };
      if (s.status === 'MISSED') current.missedCount += 1;
      else current.cancelledCount += 1;
      absentMap.set(s.patientId, current);
    }

    return {
      weekStart: startWeek,
      weekEnd: endWeek,
      timeZone: 'America/Fortaleza',
      scope: { role: roleUser, professionalId: effectiveId },
      totals: {
        completed: weekSessions.filter((s) => s.status === 'COMPLETED').length,
        missed: weekSessions.filter((s) => s.status === 'MISSED').length,
        cancelled: weekSessions.filter((s) => s.status === 'CANCELLED').length,
        confirmed: weekSessions.filter((s) => s.status === 'CONFIRMED').length,
        totalScheduled: weekSessions.length,
      },
      absentPatients: Array.from(absentMap.values()),
    };
  }, [connected, weekDate, roleUser, idUserCurrent, professionalFilter, sessions, patients]);

  const summaryMonthlyComputed = useMemo((): ApiMonthlyOperationalSummary | null => {
    if (connected) return null;
    const effectiveId =
      roleUser === 'PARTNER' ? idUserCurrent : professionalFilter || null;
    const sessionsMonth = sessions.filter((s) => {
      if (effectiveId && s.professionalId !== effectiveId) return false;
      const civilDate = extractLocalCivilDate(s.startsAt, s.timeZone);
      return civilDate.startsWith(referenceMonth);
    });

    return {
      month: referenceMonth,
      timeZone: 'America/Fortaleza',
      scope: { role: roleUser, professionalId: effectiveId },
      totals: {
        completed: sessionsMonth.filter((s) => s.status === 'COMPLETED').length,
        missed: sessionsMonth.filter((s) => s.status === 'MISSED').length,
        cancelled: sessionsMonth.filter((s) => s.status === 'CANCELLED').length,
        confirmed: sessionsMonth.filter((s) => s.status === 'CONFIRMED').length,
        totalScheduled: sessionsMonth.length,
      },
    };
  }, [connected, referenceMonth, roleUser, idUserCurrent, professionalFilter, sessions]);

  const weekly = connected ? summaryWeeklyApi : summaryWeeklyComputed;
  const monthly = connected ? summaryMonthlyApi : summaryMonthlyComputed;

  return (
    <>
      <PageHeader
        eyebrow="Acompanhe de perto"
        title="Relatórios operacionais"
        subtitle={
          roleUser === 'PARTNER'
            ? 'Consulte seus totais semanais e mensais de atendimentos (sem dados financeiros).'
            : 'Resumo semanal de realizados, faltas e desmarcações e indicadores do mês.'
        }
        action={<Button disabled={connected && (!weekly || !monthly || loadingWeekly || loadingMonthly)} onClick={() => window.print()}>↓ Imprimir / salvar PDF</Button>}
      />

      <div className="filterbar">
        <div className="field">
          <label htmlFor="report-week">Semana de referência</label>
          <input
            id="report-week"
            type="date"
            value={weekDate}
            onChange={(e) => {
              if (e.target.value && e.target.value !== weekDate) {
                weeklyGeneration.current++;
                setSummaryWeeklyApi(null);
                if (connected) { setLoadingWeekly(true); setErrorWeekly(false); }
                setDataWeek(e.target.value);
              }
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="report-month">Mês de referência</label>
          <input
            id="report-month"
            type="month"
            value={referenceMonth}
            onChange={(e) => {
              if (e.target.value && e.target.value !== referenceMonth) {
                monthlyGeneration.current++;
                setSummaryMonthlyApi(null);
                if (connected) { setLoadingMonthly(true); setErrorMonthly(false); }
                setMonthReference(e.target.value);
              }
            }}
          />
        </div>

        {isClinicManager(roleUser) && (
          <div className="field">
            <label htmlFor="report-pro">Profissional</label>
            <select
              id="report-pro"
              value={professionalFilter}
              onChange={(e) => {
                if (e.target.value === professionalFilter) return;
                weeklyGeneration.current++;
                monthlyGeneration.current++;
                setSummaryWeeklyApi(null);
                setSummaryMonthlyApi(null);
                if (connected) {
                  setLoadingWeekly(true); setLoadingMonthly(true);
                  setErrorWeekly(false); setErrorMonthly(false);
                }
                setFilterProfessional(e.target.value);
              }}
            >
              <option value="">Todas as profissionais</option>
              {professionals.map((pro) => (
                <option key={pro.id} value={pro.id}>
                  {pro.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {connected && loadingWeekly && <p role="status">Carregando resumo semanal…</p>}
      {connected && errorWeekly && (
        <div className="notice" role="alert">
          <p>Não foi possível consultar o resumo semanal.</p>
          <Button onClick={() => { weeklyGeneration.current++; setErrorWeekly(false); setLoadingWeekly(true); setRetryWeekly((value) => value + 1); }}>Tentar novamente resumo semanal</Button>
        </div>
      )}
      {connected && loadingMonthly && <p role="status">Carregando resumo mensal…</p>}
      {connected && errorMonthly && (
        <div className="notice" role="alert">
          <p>Não foi possível consultar o resumo mensal.</p>
          <Button onClick={() => { monthlyGeneration.current++; setErrorMonthly(false); setLoadingMonthly(true); setRetryMonthly((value) => value + 1); }}>Tentar novamente resumo mensal</Button>
        </div>
      )}
      {weekly && weekly.totals.totalScheduled === 0 && <p className="empty">Nenhum atendimento na semana selecionada.</p>}
      {monthly && monthly.totals.totalScheduled === 0 && <p className="empty">Nenhum atendimento no mês selecionado.</p>}

      <div className="stats">
        {weekly && <>
        <StatCard
          label="Realizados (semana)"
          value={weekly.totals.completed}
          legend={`${formatHumanDate(weekly.weekStart)} a ${formatHumanDate(weekly.weekEnd)}`}
          icon="✓"
        />
        <StatCard
          label="Faltas (semana)"
          value={weekly.totals.missed}
          legend="sem comparecimento"
          icon="◷"
        />
        <StatCard
          label="Desmarcações (semana)"
          value={weekly.totals.cancelled}
          legend="horários liberados"
          icon="×"
        />
        </>}
        {monthly && (
        <StatCard
          label="Total no mês"
          value={monthly.totals.completed}
          legend={`realizados em ${monthly.month}`}
          icon="▥"
        />
        )}
      </div>

      <div className="section-grid">
        {weekly && (
        <Panel
          title="Resumo semanal"
          subtitle={`${formatHumanDate(weekly.weekStart)} a ${formatHumanDate(weekly.weekEnd)}`}
        >
          <div className="simple-list">
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.COMPLETED}</b>
              </div>
              <StatusPill
                label={String(weekly.totals.completed)}
                tone="default"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.MISSED}</b>
              </div>
              <StatusPill
                label={String(weekly.totals.missed)}
                tone="amber"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.CANCELLED}</b>
              </div>
              <StatusPill
                label={String(weekly.totals.cancelled)}
                tone="red"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.CONFIRMED}</b>
              </div>
              <StatusPill
                label={String(weekly.totals.confirmed)}
                tone="blue"
              />
            </div>
          </div>
        </Panel>
        )}

        {monthly && (
        <Panel
          title={`Totais do mês (${monthly.month})`}
          subtitle={
            roleUser === 'PARTNER'
              ? 'Sua produção física mensal (sem informações financeiras)'
              : 'Consolidado mensal de atendimentos'
          }
        >
          <div className="simple-list">
            <div className="list-row">
              <div className="grow">
                <b>Atendimentos realizados</b>
              </div>
              <StatusPill
                label={String(monthly.totals.completed)}
                tone="default"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Faltas registradas</b>
              </div>
              <StatusPill
                label={String(monthly.totals.missed)}
                tone="amber"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Desmarcações prévias</b>
              </div>
              <StatusPill
                label={String(monthly.totals.cancelled)}
                tone="red"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Agendados / confirmados</b>
              </div>
              <StatusPill
                label={String(monthly.totals.confirmed)}
                tone="blue"
              />
            </div>
          </div>
        </Panel>
        )}
      </div>

      {weekly && (
      <div style={{ marginTop: 16 }}>
        <Panel
          title="Pacientes com faltas ou desmarcações na semana"
          subtitle="Acompanhamento de ausências no período semanal selecionado"
        >
          <div className="simple-list">
            {weekly.absentPatients.length > 0 ? (
              weekly.absentPatients.map((item) => (
                <div key={item.patientId} className="list-row">
                  <div className="grow">
                    <b>{item.patientName}</b>
                  </div>
                  {item.missedCount > 0 && (
                    <StatusPill
                      label={`${item.missedCount} falta(s)`}
                      tone="amber"
                    />
                  )}
                  {item.cancelledCount > 0 && (
                    <StatusPill
                      label={`${item.cancelledCount} desmarcação(ões)`}
                      tone="red"
                    />
                  )}
                </div>
              ))
            ) : (
              <div className="empty">Nenhuma falta ou desmarcação registrada nesta semana.</div>
            )}
          </div>
        </Panel>
      </div>
      )}
    </>
  );
}
