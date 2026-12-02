import type { Dispatch, SetStateAction } from 'react';
import type { SessionFormData, ApiErrorDetail, SeriesEditScope, AuthProfessional, ApiSession, ApiPackage, PackageConsumptionReason, SessionStatus } from '../types/agenda';
import { ApiClientError } from '../lib/api';
import { isClinicManager } from '../lib/roles';
import { extractLocalCivilDate, extractLocalTimeHHMM, generateLocalId, buildLocalWeeklyOccurrences, hasHalfOpenOverlap } from '../lib/date-time';

interface LocalAgendaState {
  sessions: ApiSession[];
  userCurrent: AuthProfessional;
  setSessions: Dispatch<SetStateAction<ApiSession[]>>;
  setDataSelected: (data: string) => void;
  showToast: (message: string) => void;
}

export function updateLocalPackageConsumption(packages: ApiPackage[], session: ApiSession, nextStatus: SessionStatus, packageId: string | null, user: AuthProfessional): ApiPackage[] {
  const target = packageId ? packages.find((pkg) => pkg.id === packageId && pkg.patientId === session.patientId) : undefined;
  if (packageId && !target) throw new Error('Pacote inválido para este paciente.');
  const reason: PackageConsumptionReason | null = target && nextStatus === 'COMPLETED' ? 'COMPLETED_ATTENDANCE'
    : target && nextStatus === 'MISSED' && target.coverageType === 'HEALTH_PLAN' ? 'UNNOTIFIED_HEALTH_PLAN_ABSENCE' : null;
  const existing = target?.consumptions.find((item) => item.sessionId === session.id);
  if (target && !existing && target.remainingSessions <= 0 && (reason || nextStatus === 'CONFIRMED')) {
    throw new Error('Não há saldo de sessões disponível neste pacote.');
  }
  const now = new Date().toISOString();
  return packages.map((pkg) => {
    const kept = pkg.consumptions.filter((item) => item.sessionId !== session.id);
    const consumptions = pkg.id === packageId && reason ? [...kept, {
      id: existing?.id ?? generateLocalId(), packageId: pkg.id, sessionId: session.id, sessionStatus: nextStatus,
      sessionStartsAt: session.startsAt, sessionEndsAt: session.endsAt, reason, recordedById: user.id, recordedAt: now,
    }] : kept;
    const usedSessions = consumptions.length;
    return { ...pkg, consumptions, usedSessions, remainingSessions: pkg.totalSessions - usedSessions,
      completedSessionsCount: consumptions.filter((item) => item.reason === 'COMPLETED_ATTENDANCE').length,
      healthPlanBillableAbsencesCount: consumptions.filter((item) => item.reason === 'UNNOTIFIED_HEALTH_PLAN_ABSENCE').length };
  });
}

export function saveLocalAppointment(
  payload: SessionFormData,
  { sessions, userCurrent, setSessions, setDataSelected, showToast }: LocalAgendaState,
) {
  if (userCurrent.role === 'PARTNER' && payload.professionalId !== userCurrent.id) {
    throw new Error('Acesso negado: você só pode alterar a própria agenda.');
  }
  if (!payload.sessionId && payload.serviceLocation !== 'CLINIC' && payload.serviceLocation !== 'HOME') {
    throw new Error('Informe o local do atendimento.');
  }

  const startUtc = new Date(payload.startsAt).toISOString();
  const endUtc = new Date(payload.endsAt).toISOString();

  if (!payload.sessionId && payload.repeatMonths && payload.repeatMonths > 0) {
    if (!isClinicManager(userCurrent.role)) {
      throw new Error('Apenas a administradora pode criar séries recorrentes.');
    }
    const civilDate = extractLocalCivilDate(startUtc, payload.timeZone);
    const startHHMM = extractLocalTimeHHMM(startUtc, payload.timeZone);
    const endHHMM = extractLocalTimeHHMM(endUtc, payload.timeZone);
    const occurrences = buildLocalWeeklyOccurrences(
      civilDate,
      startHHMM,
      endHHMM,
      payload.repeatMonths as 1 | 2 | 3,
    );

    const conflicts: ApiErrorDetail[] = [];
    occurrences.forEach((occ, index) => {
      const match = sessions.find(
        (s) =>
          s.professionalId === payload.professionalId &&
          s.status !== 'CANCELLED' &&
          hasHalfOpenOverlap(occ.startsAt, occ.endsAt, s.startsAt, s.endsAt),
      );
      if (match) {
        conflicts.push({
          field: `occurrences[${index}]`,
          message: 'Conflito de horário.',
          startsAt: occ.startsAt,
          endsAt: occ.endsAt,
          conflictingSessionId: match.id,
        });
      }
    });

    if (conflicts.length > 0) {
      throw new ApiClientError(409, {
        error: {
          code: 'SCHEDULE_CONFLICT',
          message: `Conflito de horário em ${conflicts.length} ocorrência(s) da série.`,
          details: conflicts,
        },
      });
    }

    const seriesId = generateLocalId();
    const createdList: ApiSession[] = occurrences.map((occ) => ({
      id: generateLocalId(),
      patientId: payload.patientId,
      professionalId: payload.professionalId,
      packageId: payload.packageId ?? null,
      serviceLocation: payload.serviceLocation,
      seriesId: seriesId,
      startsAt: occ.startsAt,
      endsAt: occ.endsAt,
      timeZone: payload.timeZone,
      status: 'CONFIRMED',
    }));
    setSessions((previous) => [...previous, ...createdList]);
    setDataSelected(civilDate);
    showToast(`Série semanal criada com ${createdList.length} ocorrências.`);
    return;
  }

  if (payload.sessionId) {
    const anchor = sessions.find((s) => s.id === payload.sessionId);
    if (!anchor) return;
    const scope = payload.scope || 'SINGLE';

    if (scope !== 'SINGLE' && anchor.seriesId) {
      const differenceMs = new Date(startUtc).getTime() - new Date(anchor.startsAt).getTime();
      const durationMs = new Date(endUtc).getTime() - new Date(startUtc).getTime();
      const targets = sessions.filter((s) => {
        if (s.seriesId !== anchor.seriesId || s.status !== 'CONFIRMED') return false;
        if (s.id === anchor.id) return true;
        if (scope === 'THIS_AND_FUTURE') return s.startsAt >= anchor.startsAt;
        return true;
      });
      const targetIds = new Set(targets.map((t) => t.id));
      const conflicts: ApiErrorDetail[] = [];

      const shifted = targets.map((t) => {
        const newStart = new Date(new Date(t.startsAt).getTime() + differenceMs).toISOString();
        const newEnd = new Date(new Date(newStart).getTime() + durationMs).toISOString();
        const match = sessions.find(
          (other) =>
            !targetIds.has(other.id) &&
            other.professionalId === payload.professionalId &&
            other.status !== 'CANCELLED' &&
            hasHalfOpenOverlap(newStart, newEnd, other.startsAt, other.endsAt),
        );
        if (match) {
          conflicts.push({
            field: 'startsAt',
            message: 'Conflito de horário.',
            startsAt: newStart,
            endsAt: newEnd,
            conflictingSessionId: match.id,
          });
        }
        return { id: t.id, startsAt: newStart, endsAt: newEnd };
      });

      if (conflicts.length > 0) {
        throw new ApiClientError(409, {
          error: {
            code: 'SCHEDULE_CONFLICT',
            message: `Conflito de horário em ${conflicts.length} ocorrência(s) da série.`,
            details: conflicts,
          },
        });
      }

      const shiftMap = new Map(shifted.map((item) => [item.id, item]));
      setSessions((previous) =>
        previous.map((s) => {
          const up = shiftMap.get(s.id);
          return up
            ? {
                ...s,
                professionalId: payload.professionalId,
                startsAt: up.startsAt,
                endsAt: up.endsAt,
                timeZone: payload.timeZone,
              }
            : s;
        }),
      );
      setDataSelected(extractLocalCivilDate(startUtc, payload.timeZone));
      showToast(`${shifted.length} ocorrências da série remarcadas.`);
      return;
    }
  }

  const conflict = sessions.find(
    (s) =>
      s.id !== payload.sessionId &&
      s.professionalId === payload.professionalId &&
      s.status !== 'CANCELLED' &&
      hasHalfOpenOverlap(startUtc, endUtc, s.startsAt, s.endsAt),
  );
  if (conflict) {
    throw new Error('Horário indisponível para a profissional.');
  }

  if (payload.sessionId) {
    setSessions((previous) =>
      previous.map((s) =>
        s.id === payload.sessionId
          ? {
              ...s,
              professionalId: payload.professionalId,
              startsAt: startUtc,
              endsAt: endUtc,
              timeZone: payload.timeZone,
            }
          : s,
      ),
    );
    showToast('Horário remarcado.');
  } else {
    const created: ApiSession = {
      id: generateLocalId(),
      patientId: payload.patientId,
      professionalId: payload.professionalId,
      packageId: payload.packageId ?? null,
      serviceLocation: payload.serviceLocation,
      seriesId: null,
      startsAt: startUtc,
      endsAt: endUtc,
      timeZone: payload.timeZone,
      status: 'CONFIRMED',
    };
    setSessions((previous) => [...previous, created]);
    showToast('Agendamento criado.');
  }
  setDataSelected(extractLocalCivilDate(startUtc, payload.timeZone));
}

export function changeLocalStatus(
  sessionId: string,
  nextStatus: SessionStatus,
  scope: SeriesEditScope,
  { sessions, userCurrent, setSessions, showToast }: LocalAgendaState,
  correction = false,
) {
  const target = sessions.find((s) => s.id === sessionId);
  if (!target) return;

  if (target.status !== 'CONFIRMED' && !(correction && isClinicManager(userCurrent.role))) {
    throw new Error('Atendimento já encerrado (Realizado, Faltou ou Desmarcado) não pode mais ser alterado.');
  }

  if (userCurrent.role === 'PARTNER' && target.professionalId !== userCurrent.id) {
    throw new Error('Acesso negado: você só pode alterar a própria agenda.');
  }

  if (target.status !== nextStatus && (nextStatus === 'COMPLETED' || nextStatus === 'MISSED') && new Date(target.endsAt).getTime() > Date.now()) {
    throw new Error('Presença ou falta só pode ser registrada após o fim previsto.');
  }

  const nowIso = new Date().toISOString();

  if (scope !== 'SINGLE' && target.seriesId && nextStatus === 'CANCELLED') {
    setSessions((previous) =>
      previous.map((s) => {
        if (s.seriesId !== target.seriesId || s.status !== 'CONFIRMED') return s;
        if (scope === 'THIS_AND_FUTURE' && s.startsAt < target.startsAt) return s;
        return {
          ...s,
          status: 'CANCELLED',
          statusUpdatedAt: nowIso,
          statusUpdatedById: userCurrent.id,
        };
      }),
    );
    showToast('Ocorrências da série canceladas.');
    return;
  }

  setSessions((previous) =>
    previous.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            status: nextStatus,
            statusUpdatedAt: nowIso,
            statusUpdatedById: userCurrent.id,
          }
        : s,
    ),
  );
  showToast('Status atualizado.');
}
