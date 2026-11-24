import React, { useEffect, useState } from 'react';
import type {
  ApiSession,
  ApiSessionStatusChange,
  Role,
  SeriesEditScope,
  SessionStatus,
} from '../../types/agenda';
import {
  extractLocalCivilDate,
  extractLocalTimeHHMM,
  formatHumanDate,
  formatTimeInterval,
  getDurationMinutes,
} from '../../lib/date-time';
import { STATUS_LABELS } from '../../lib/status';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';
import { StatusPill } from '../ui/StatusPill';
import { StatusQuickSelector } from './StatusQuickSelector';

export interface SessionDetailModalProps {
  session: ApiSession;
  patientName: string;
  professionalName: string;
  statusUpdatedByName?: string | null;
  currentUserId: string;
  currentUserRole: Role;
  canModify: boolean;
  packageSummary?: string;
  onLoadStatusHistory?: (sessionId: string) => Promise<ApiSessionStatusChange[]>;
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
  statusUpdatedByName,
  currentUserRole,
  canModify,
  packageSummary,
  onLoadStatusHistory,
  onClose,
  onEditSchedule,
  onUpdateStatus,
  onCancelSession,
}: SessionDetailModalProps) {
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [cancelScope, setCancelScope] = useState<SeriesEditScope>('SINGLE');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [history, setHistory] = useState<ApiSessionStatusChange[]>([]);

  const belongsToSeries = Boolean(session.seriesId);
  const isCompletedLocked = session.status === 'COMPLETED';
  const civilDate = extractLocalCivilDate(session.startsAt, session.timeZone);
  const intervalLabel = formatTimeInterval(session.startsAt, session.endsAt, session.timeZone);
  const durationMinutes = getDurationMinutes(session.startsAt, session.endsAt);

  useEffect(() => {
    let active = true;
    if (onLoadStatusHistory) {
      onLoadStatusHistory(session.id)
        .then((items) => {
          if (active) setHistory(items);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [session.id, onLoadStatusHistory]);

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
        canModify && !isCompletedLocked ? (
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
        ) : (
          <Button onClick={onClose}>Fechar</Button>
        )
      }
    >
      <div className="notice">
        <div className="notice-header-row">
          <div>
            <b>{patientName}</b>
            {belongsToSeries ? <span className="series-badge">↻ Série semanal</span> : null}
          </div>
          <StatusPill status={session.status} />
        </div>
        {formatHumanDate(civilDate)} · {intervalLabel} ({durationMinutes} min) · {professionalName}
        {packageSummary ? (
          <>
            <br />
            {packageSummary}
          </>
        ) : null}
        {session.statusUpdatedAt && (
          <div className="status-audit-note">
            Última atualização de status:{' '}
            <b>{statusUpdatedByName || professionalName}</b> em{' '}
            {formatHumanDate(extractLocalCivilDate(session.statusUpdatedAt, session.timeZone))} às{' '}
            {extractLocalTimeHHMM(session.statusUpdatedAt, session.timeZone)}
          </div>
        )}
      </div>

      {isCompletedLocked ? (
        <div className="form-note" style={{ marginBottom: 14 }}>
          Este atendimento já foi marcado como <b>Realizado</b> e está concluído. Não é mais
          possível alterar seu status ou cancelar a sessão.
        </div>
      ) : canModify ? (
        <>
          <FormField label="Marcar presença / status da sessão">
            <StatusQuickSelector
              value={status}
              onChange={setStatus}
              disabled={submitting}
            />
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
        </>
      ) : (
        <div className="form-note">
          Somente a profissional responsável pelo atendimento ou a administradora podem alterar o
          status desta sessão.
        </div>
      )}

      {history.length > 0 && (
        <div className="status-history-box">
          <b>Registro de alterações de status</b>
          <div className="status-history-list">
            {history.map((item) => {
              const changeDate = formatHumanDate(
                extractLocalCivilDate(item.changedAt, session.timeZone),
              );
              const changeTime = extractLocalTimeHHMM(item.changedAt, session.timeZone);
              return (
                <div key={item.id} className="status-history-row">
                  <span>
                    {item.previousStatus
                      ? `${STATUS_LABELS[item.previousStatus]} → ${STATUS_LABELS[item.newStatus]}`
                      : `Criado como ${STATUS_LABELS[item.newStatus]}`}
                  </span>
                  <small>
                    {item.changedBy.name} · {changeDate} {changeTime}
                  </small>
                </div>
              );
            })}
          </div>
        </div>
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
