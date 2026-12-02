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
  nameProfessional: string;
  nameGuardianStatus?: string | null;
  idUserCurrent: string;
  roleUserCurrent: Role;
  canModify: boolean;
  summaryPackage?: string;
  onLoadHistoryStatus?: (sessionId: string) => Promise<ApiSessionStatusChange[]>;
  onClose: () => void;
  onEditTime: (session: ApiSession) => void;
  onUpdateStatus: (
    sessionId: string,
    nextStatus: SessionStatus,
    scope?: SeriesEditScope,
    correction?: boolean,
  ) => Promise<void>;
  onCancelSession: (sessionId: string, scope?: SeriesEditScope) => Promise<void>;
}

export function SessionDetailModal({
  session: session,
  patientName: patientName,
  nameProfessional: nameProfessional,
  nameGuardianStatus: nameGuardianStatus,
  roleUserCurrent: roleUserCurrent,
  canModify: canModify,
  summaryPackage: summaryPackage,
  onLoadHistoryStatus: onLoadHistoryStatus,
  onClose: onClose,
  onEditTime: onEditTime,
  onUpdateStatus: onUpdateStatus,
  onCancelSession: onCancelSession,
}: SessionDetailModalProps) {
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [scopeCancellation, setScopeCancellation] = useState<SeriesEditScope>('SINGLE');
  const [modeCorrection, setModeCorrection] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [messageError, setMessageError] = useState('');
  const [history, setHistory] = useState<ApiSessionStatusChange[]>([]);
  const dirty = status !== session.status || scopeCancellation !== 'SINGLE';

  const belongsToSeries = Boolean(session.seriesId);
  const isEndStatusLocked = session.status !== 'CONFIRMED';
  const canEditStatus = canModify && (!isEndStatusLocked || modeCorrection);
  const civilDate = extractLocalCivilDate(session.startsAt, session.timeZone);
  const intervalLabel = formatTimeInterval(session.startsAt, session.endsAt, session.timeZone);
  const durationMinutes = getDurationMinutes(session.startsAt, session.endsAt);

  useEffect(() => {
    let active = true;
    if (onLoadHistoryStatus) {
      onLoadHistoryStatus(session.id)
        .then((items) => {
          if (active) setHistory(items);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [session.id, onLoadHistoryStatus]);

  const saveStatus = async () => {
    setMessageError('');
    setSubmitting(true);
    try {
      const scopeEffective =
        !modeCorrection && status === 'CANCELLED' && belongsToSeries ? scopeCancellation : 'SINGLE';
      await onUpdateStatus(session.id, status, scopeEffective, modeCorrection);
    } catch (error) {
      setMessageError(error instanceof Error ? error.message : 'Falha ao atualizar status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancellation = async () => {
    setMessageError('');
    setSubmitting(true);
    try {
      await onCancelSession(session.id, belongsToSeries ? scopeCancellation : 'SINGLE');
    } catch (error) {
      setMessageError(error instanceof Error ? error.message : 'Falha ao cancelar sessão.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      title="Detalhes do atendimento"
      onClose={onClose}
      dirty={dirty}
      busy={submitting}
      actions={(requestClose, requestDiscard) => (
        canModify && !isEndStatusLocked ? (
          <>
            <Button variant="danger" onClick={handleCancellation} disabled={submitting}>
              {belongsToSeries && scopeCancellation !== 'SINGLE'
                ? 'Cancelar série (liberar vagas)'
                : 'Cancelar sessão (liberar vaga)'}
            </Button>
            <Button onClick={() => onEditTime(session)} disabled={submitting || dirty}>
              Remarcar horário
            </Button>
            <Button variant="primary" onClick={saveStatus} disabled={submitting}>
              {submitting ? 'Salvando...' : 'Salvar status'}
            </Button>
          </>
        ) : modeCorrection && roleUserCurrent === 'ADMIN' ? (
          <>
            <Button onClick={() => requestDiscard(() => { setModeCorrection(false); setStatus(session.status); setScopeCancellation('SINGLE'); })} disabled={submitting}>
              Cancelar correção
            </Button>
            <Button variant="primary" onClick={saveStatus} disabled={submitting}>
              {submitting ? 'Corrigindo...' : 'Aplicar correção'}
            </Button>
          </>
        ) : (
          <>
            {isEndStatusLocked && roleUserCurrent === 'ADMIN' && (
              <Button onClick={() => setModeCorrection(true)}>
                Corrigir status e saldo
              </Button>
            )}
            <Button onClick={requestClose} disabled={submitting}>Fechar</Button>
          </>
        )
      )}
    >
      <div className="notice">
        <div className="notice-header-row">
          <div>
            <b>{patientName}</b>
            {belongsToSeries ? <span className="series-badge">↻ Série semanal</span> : null}
          </div>
          <StatusPill status={session.status} />
        </div>
        {formatHumanDate(civilDate)} · {intervalLabel} ({durationMinutes} min) · {nameProfessional}
        <br />
        Local: {session.serviceLocation === 'CLINIC' ? 'Clínica' : session.serviceLocation === 'HOME' ? 'Domicílio' : 'Não informado'}
        {summaryPackage ? (
          <>
            <br />
            {summaryPackage}
          </>
        ) : null}
        {session.statusUpdatedAt && (
          <div className="status-audit-note">
            Última atualização de status:{' '}
            <b>{nameGuardianStatus || nameProfessional}</b> em{' '}
            {formatHumanDate(extractLocalCivilDate(session.statusUpdatedAt, session.timeZone))} às{' '}
            {extractLocalTimeHHMM(session.statusUpdatedAt, session.timeZone)}
          </div>
        )}
      </div>

      {isEndStatusLocked && !modeCorrection ? (
        <div className="form-note" style={{ marginBottom: 14 }}>
          Este atendimento já foi registrado como <b>{STATUS_LABELS[session.status]}</b>. Não é mais
          possível alterar seu status, remarcar ou cancelar a sessão
          {roleUserCurrent === 'ADMIN'
            ? ' (use "Corrigir status e saldo" caso seja necessário um ajuste administrativo).'
            : '.'}
        </div>
      ) : canEditStatus ? (
        <>
          {dirty && !modeCorrection && <p className="form-note">Para remarcar, salve ou descarte a alteração de status.</p>}
          <FormField
            label={
              modeCorrection
                ? 'Correção administrativa de status (ajusta o saldo do pacote)'
                : 'Marcar presença / status da sessão'
            }
          >
            <StatusQuickSelector
              value={status}
              onChange={setStatus}
              disabled={submitting}
            />
          </FormField>

          {!modeCorrection && belongsToSeries && roleUserCurrent === 'ADMIN' && (
            <FormField label="Alcance do cancelamento na série" htmlFor="session-cancel-scope">
              <select
                id="session-cancel-scope"
                value={scopeCancellation}
                onChange={(e) => setScopeCancellation(e.target.value as SeriesEditScope)}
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
              const changeData = formatHumanDate(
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
                    {item.changedBy.name} · {changeData} {changeTime}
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
        {messageError}
      </div>
    </ModalDialog>
  );
}
