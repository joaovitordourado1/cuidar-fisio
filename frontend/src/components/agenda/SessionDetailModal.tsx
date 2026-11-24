import React, { useState } from 'react';
import type { ApiSession, SessionStatus } from '../../types/agenda';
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
  packageSummary?: string;
  onClose: () => void;
  onEditSchedule: (session: ApiSession) => void;
  onUpdateStatus: (sessionId: string, nextStatus: SessionStatus) => Promise<void>;
  onCancelSession: (sessionId: string) => Promise<void>;
}

export function SessionDetailModal({
  session,
  patientName,
  professionalName,
  packageSummary,
  onClose,
  onEditSchedule,
  onUpdateStatus,
  onCancelSession,
}: SessionDetailModalProps) {
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const civilDate = extractLocalCivilDate(session.startsAt, session.timeZone);
  const intervalLabel = formatTimeInterval(session.startsAt, session.endsAt, session.timeZone);
  const durationMinutes = getDurationMinutes(session.startsAt, session.endsAt);

  const handleSaveStatus = async () => {
    setErrorMessage('');
    setSubmitting(true);
    try {
      await onUpdateStatus(session.id, status);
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
      await onCancelSession(session.id);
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
              Cancelar sessão (liberar vaga)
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
