import React, { useState } from 'react';
import type { ApiSession, Role, SeriesEditScope, SessionStatus } from '../../types/agenda';
import {
  extractLocalCivilDate,
  formatHumanDate,
  formatTimeInterval,
  getDurationMinutes,
} from '../../lib/date-time';
import { STATUS_LABELS, STATUS_ORDER } from '../../lib/status';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

export interface SessionDetailModalProps {
  session: ApiSession;
  patientName: string;
  professionalName: string;
  currentUserRole: Role;
  packageSummary?: string;
  onClose: () => void;
  onEditSchedule: (session: ApiSession) => void;
  onUpdateStatus: (
    sessionId: string,
    nextStatus: SessionStatus,
    scope?: SeriesEditScope,
  ) => Promise<void>;
  onCancelSession: (sessionId: string, scope?: SeriesEditScope) => Promise<void>;
}

export function SessionDetailModal({
  session,
  patientName,
  professionalName,
  currentUserRole,
  packageSummary,
  onClose,
  onEditSchedule,
  onUpdateStatus,
  onCancelSession,
}: SessionDetailModalProps) {
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [cancelScope, setCancelScope] = useState<SeriesEditScope>('SINGLE');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const belongsToSeries = Boolean(session.seriesId);
  const civilDate = extractLocalCivilDate(session.startsAt, session.timeZone);
  const intervalLabel = formatTimeInterval(session.startsAt, session.endsAt, session.timeZone);
  const durationMinutes = getDurationMinutes(session.startsAt, session.endsAt);

  const handleSaveStatus = async () => {
    setErrorMessage('');
    setSubmitting(true);
    try {
      const effectiveScope = status === 'CANCELLED' && belongsToSeries ? cancelScope : 'SINGLE';
      await onUpdateStatus(session.id, status, effectiveScope);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Falha ao atualizar status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setErrorMessage('');
    setSubmitting(true);
    try {
      await onCancelSession(session.id, belongsToSeries ? cancelScope : 'SINGLE');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Falha ao cancelar sessão.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      title="Detalhes do atendimento"
      onClose={onClose}
      actions={
        <>
          {session.status !== 'CANCELLED' && (
            <Button variant="danger" onClick={handleCancel} disabled={submitting}>
              {belongsToSeries && cancelScope !== 'SINGLE'
                ? 'Cancelar série (liberar vagas)'
                : 'Cancelar sessão (liberar vaga)'}
            </Button>
          )}
          <Button onClick={() => onEditSchedule(session)} disabled={submitting}>
            Remarcar horário
          </Button>
          <Button variant="primary" onClick={handleSaveStatus} disabled={submitting}>
            {submitting ? 'Salvando...' : 'Salvar status'}
          </Button>
        </>
      }
    >
      <div className="notice">
        <b>{patientName}</b>
        {belongsToSeries ? <span className="series-badge">↻ Série semanal</span> : null}
        <br />
        {formatHumanDate(civilDate)} · {intervalLabel} ({durationMinutes} min) · {professionalName}
        {packageSummary ? (
          <>
            <br />
            {packageSummary}
          </>
        ) : null}
      </div>

      <FormField label="Status da sessão" htmlFor="session-status-select">
        <select
          id="session-status-select"
          value={status}
          onChange={(e) => setStatus(e.target.value as SessionStatus)}
        >
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </FormField>

      {belongsToSeries && currentUserRole === 'ADMIN' && (
        <FormField label="Alcance do cancelamento na série" htmlFor="session-cancel-scope">
          <select
            id="session-cancel-scope"
            value={cancelScope}
            onChange={(e) => setCancelScope(e.target.value as SeriesEditScope)}
          >
            <option value="SINGLE">Apenas esta ocorrência</option>
            <option value="THIS_AND_FUTURE">
              Esta e as próximas ocorrências (preserva histórico)
            </option>
            <option value="ALL">Toda a série pendente (preserva realizadas/faltas)</option>
          </select>
        </FormField>
      )}

      <div className="form-note">
        Cancelar altera o status para <b>Desmarcado</b> (<code>CANCELLED</code>), liberando o
        intervalo <code>{intervalLabel}</code> para outro atendimento sem apagar o histórico.
      </div>

      <div className="error" role="alert">
        {errorMessage}
      </div>
    </ModalDialog>
  );
}
