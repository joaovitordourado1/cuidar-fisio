import React, { useEffect, useMemo, useState } from 'react';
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
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isActive = true;
    const filterId =
      roleUser === 'PARTNER' ? undefined : professionalFilter || undefined;

    if (onLoadWeeklySummary || onLoadMonthlySummary) {
      setLoading(true);
      Promise.all([
        onLoadWeeklySummary
          ? onLoadWeeklySummary(weekDate, filterId).catch(() => null)
          : Promise.resolve(null),
        onLoadMonthlySummary
          ? onLoadMonthlySummary(referenceMonth, filterId).catch(() => null)
          : Promise.resolve(null),
      ])
        .then(([weekly, monthly]) => {
          if (!isActive) return;
          if (weekly) setSummaryWeeklyApi(weekly);
          if (monthly) setSummaryMonthlyApi(monthly);
        })
        .finally(() => {
          if (isActive) setLoading(false);
        });
    }
    return () => {
      isActive = false;
    };
  }, [
    weekDate,
    referenceMonth,
    professionalFilter,
    roleUser,
    onLoadWeeklySummary,
    onLoadMonthlySummary,
  ]);

  const summaryWeeklyComputed = useMemo((): ApiWeeklyOperationalSummary => {
    if (summaryWeeklyApi) return summaryWeeklyApi;

    const dates = getWeekDates(parseCivilDate(weekDate));
    const startWeek = toIsoDate(dates[0]);
    const endWeek = toIsoDate(dates[4]);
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
  }, [summaryWeeklyApi, weekDate, roleUser, idUserCurrent, professionalFilter, sessions, patients]);

  const summaryMonthlyComputed = useMemo((): ApiMonthlyOperationalSummary => {
    if (summaryMonthlyApi) return summaryMonthlyApi;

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
  }, [summaryMonthlyApi, referenceMonth, roleUser, idUserCurrent, professionalFilter, sessions]);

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
        action={<Button onClick={() => window.print()}>↓ Imprimir / salvar PDF</Button>}
      />

      <div className="filterbar">
        <div className="field">
          <label htmlFor="report-week">Semana de referência</label>
          <input
            id="report-week"
            type="date"
            value={weekDate}
            onChange={(e) => {
              if (e.target.value) {
                setSummaryWeeklyApi(null);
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
              if (e.target.value) {
                setSummaryMonthlyApi(null);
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
                setSummaryWeeklyApi(null);
                setSummaryMonthlyApi(null);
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

      <div className="stats">
        <StatCard
          label="Realizados (semana)"
          value={summaryWeeklyComputed.totals.completed}
          legend={`${formatHumanDate(summaryWeeklyComputed.weekStart)} a ${formatHumanDate(summaryWeeklyComputed.weekEnd)}`}
          icon="✓"
        />
        <StatCard
          label="Faltas (semana)"
          value={summaryWeeklyComputed.totals.missed}
          legend="sem comparecimento"
          icon="◷"
        />
        <StatCard
          label="Desmarcações (semana)"
          value={summaryWeeklyComputed.totals.cancelled}
          legend="horários liberados"
          icon="×"
        />
        <StatCard
          label="Total no mês"
          value={summaryMonthlyComputed.totals.completed}
          legend={`realizados em ${summaryMonthlyComputed.month}`}
          icon="▥"
        />
      </div>

      <div className="section-grid">
        <Panel
          title="Resumo semanal"
          subtitle={`${formatHumanDate(summaryWeeklyComputed.weekStart)} a ${formatHumanDate(summaryWeeklyComputed.weekEnd)}${loading ? ' · Atualizando...' : ''}`}
        >
          <div className="simple-list">
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.COMPLETED}</b>
              </div>
              <StatusPill
                label={String(summaryWeeklyComputed.totals.completed)}
                tone="default"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.MISSED}</b>
              </div>
              <StatusPill
                label={String(summaryWeeklyComputed.totals.missed)}
                tone="amber"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.CANCELLED}</b>
              </div>
              <StatusPill
                label={String(summaryWeeklyComputed.totals.cancelled)}
                tone="red"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS.CONFIRMED}</b>
              </div>
              <StatusPill
                label={String(summaryWeeklyComputed.totals.confirmed)}
                tone="blue"
              />
            </div>
          </div>
        </Panel>

        <Panel
          title={`Totais do mês (${summaryMonthlyComputed.month})`}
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
                label={String(summaryMonthlyComputed.totals.completed)}
                tone="default"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Faltas registradas</b>
              </div>
              <StatusPill
                label={String(summaryMonthlyComputed.totals.missed)}
                tone="amber"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Desmarcações prévias</b>
              </div>
              <StatusPill
                label={String(summaryMonthlyComputed.totals.cancelled)}
                tone="red"
              />
            </div>
            <div className="list-row">
              <div className="grow">
                <b>Agendados / confirmados</b>
              </div>
              <StatusPill
                label={String(summaryMonthlyComputed.totals.confirmed)}
                tone="blue"
              />
            </div>
          </div>
        </Panel>
      </div>

      <div style={{ marginTop: 16 }}>
        <Panel
          title="Pacientes com faltas ou desmarcações na semana"
          subtitle="Acompanhamento de ausências no período semanal selecionado"
        >
          <div className="simple-list">
            {summaryWeeklyComputed.absentPatients.length > 0 ? (
              summaryWeeklyComputed.absentPatients.map((item) => (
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
    </>
  );
}
