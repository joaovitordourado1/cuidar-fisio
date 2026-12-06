import React, { useEffect, useState } from 'react';
import { isClinicManager } from '../../lib/roles';
import type {
  ApiSession,
  ApiSessionStatusChange,
  ApiSessionPackageChange,
  ApiPackage,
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
  packages: ApiPackage[];
  onReassignPackage: (sessionId: string, packageId: string | null, reason: string) => Promise<void>;
  onLoadPackageHistory: (sessionId: string) => Promise<ApiSessionPackageChange[]>;
  onLoadHistoryStatus?: (sessionId: string) => Promise<ApiSessionStatusChange[]>;
  onClose: () => void;
  onEditTime: (session: ApiSession) => void;
  onUpdateStatus: (
    sessionId: string,
    nextStatus: SessionStatus,
    scope?: SeriesEditScope,
    correction?: boolean,
    reason?: string,
  ) => Promise<void>;
  onCancelSession: (sessionId: string, scope?: SeriesEditScope) => Promise<void>;
  onOpenEvolution?: (patientId: string, sessionId: string) => void;
}

export function SessionDetailModal({
  session: session,
  patientName: patientName,
  nameProfessional: nameProfessional,
  nameGuardianStatus: nameGuardianStatus,
  roleUserCurrent: roleUserCurrent,
  canModify: canModify,
  summaryPackage: summaryPackage,
  packages,
  onReassignPackage,
  onLoadPackageHistory,
  onLoadHistoryStatus: onLoadHistoryStatus,
  onClose: onClose,
  onEditTime: onEditTime,
  onUpdateStatus: onUpdateStatus,
  onCancelSession: onCancelSession,
  onOpenEvolution,
}: SessionDetailModalProps) {
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [scopeCancellation, setScopeCancellation] = useState<SeriesEditScope>('SINGLE');
  const [modeCorrection, setModeCorrection] = useState(false);
  const [statusReason, setStatusReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [messageError, setMessageError] = useState('');
  const [history, setHistory] = useState<ApiSessionStatusChange[]>([]);
  const [packageChoice, setPackageChoice] = useState('');
  const [packageReason, setPackageReason] = useState('');
  const [packageHistory, setPackageHistory] = useState<ApiSessionPackageChange[]>([]);
  const statusDirty = status !== session.status || scopeCancellation !== 'SINGLE' || statusReason !== '';
  const packageDirty = packageChoice !== '' || packageReason !== '';
  const dirty = statusDirty || packageDirty;

  const belongsToSeries = Boolean(session.seriesId);
  const isEndStatusLocked = session.status !== 'CONFIRMED';
  const canEditStatus = canModify && (!isEndStatusLocked || modeCorrection);
  const civilDate = extractLocalCivilDate(session.startsAt, session.timeZone);
  const intervalLabel = formatTimeInterval(session.startsAt, session.endsAt, session.timeZone);
  const durationMinutes = getDurationMinutes(session.startsAt, session.endsAt);
  const packageLabel = (id: string | null) => {
    if (!id) return 'Sessão avulsa';
    const patientPackages = packages.filter((pkg) => pkg.patientId === session.patientId);
    const index = patientPackages.findIndex((pkg) => pkg.id === id);
    return index < 0 ? 'Pacote indisponível' : `Pacote ${index + 1} (${patientPackages[index].coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular'})`;
  };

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

  useEffect(() => {
    let active = true;
    onLoadPackageHistory(session.id).then((items) => { if (active) setPackageHistory(items); }).catch(() => {
      if (active) setMessageError('Não foi possível carregar o histórico de pacotes.');
    });
    return () => { active = false; };
  }, [session.id, onLoadPackageHistory]);

  const savePackage = async () => {
    if (!packageChoice) { setMessageError('Escolha um pacote ou sessão avulsa.'); return; }
    if (isEndStatusLocked && !packageReason.trim()) { setMessageError('Informe a justificativa da correção.'); return; }
    setMessageError('');
    setSubmitting(true);
    try { await onReassignPackage(session.id, packageChoice === 'none' ? null : packageChoice, packageReason); }
    catch (error) { setMessageError(error instanceof Error ? error.message : 'Não foi possível alterar o pacote.'); }
    finally { setSubmitting(false); }
  };

  const saveStatus = async () => {
    setMessageError('');
    setSubmitting(true);
    try {
      const scopeEffective =
        !modeCorrection && status === 'CANCELLED' && belongsToSeries ? scopeCancellation : 'SINGLE';
      await onUpdateStatus(session.id, status, scopeEffective, modeCorrection, modeCorrection ? statusReason.trim() || undefined : undefined);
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
            <Button variant="danger" onClick={handleCancellation} disabled={submitting || packageDirty}>
              {belongsToSeries && scopeCancellation !== 'SINGLE'
                ? 'Cancelar série (liberar vagas)'
                : 'Cancelar sessão (liberar vaga)'}
            </Button>
            <Button onClick={() => onEditTime(session)} disabled={submitting || dirty}>
              Remarcar horário
            </Button>
            <Button variant="primary" onClick={saveStatus} disabled={submitting || packageDirty}>
              {submitting ? 'Salvando...' : 'Salvar status'}
            </Button>
          </>
        ) : modeCorrection && isClinicManager(roleUserCurrent) ? (
          <>
            <Button onClick={() => requestDiscard(() => { setModeCorrection(false); setStatus(session.status); setScopeCancellation('SINGLE'); })} disabled={submitting}>
              Cancelar correção
            </Button>
            <Button variant="primary" onClick={saveStatus} disabled={submitting || packageDirty}>
              {submitting ? 'Corrigindo...' : 'Aplicar correção'}
            </Button>
          </>
        ) : (
          <>
            {isEndStatusLocked && isClinicManager(roleUserCurrent) && (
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

      {session.status === 'COMPLETED' && onOpenEvolution && (
        <div className="status-history-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <b>Fechamento clínico</b>
            <p className="form-note" style={{ margin: 0 }}>
              Presença confirmada. Abrir ou cancelar a evolução não desfaz a presença nem o consumo do pacote.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              onClose();
              onOpenEvolution(session.patientId, session.id);
            }}
          >
            Registrar evolução →
          </Button>
        </div>
      )}

      {canModify && (!isEndStatusLocked || isClinicManager(roleUserCurrent)) && (
        <div className="status-history-box">
          <FormField label="Alterar pacote" htmlFor="reassign-package">
            <select id="reassign-package" value={packageChoice} onChange={(event) => setPackageChoice(event.target.value)} disabled={submitting}>
              <option value="" disabled>Selecione uma opção</option>
              <option value="none">Sessão avulsa</option>
              {packages.filter((pkg) => pkg.patientId === session.patientId).map((pkg) => (
                <option key={pkg.id} value={pkg.id} disabled={pkg.remainingSessions <= 0 && pkg.id !== session.packageId && (session.status === 'CONFIRMED' || session.status === 'COMPLETED' || (session.status === 'MISSED' && pkg.coverageType === 'HEALTH_PLAN'))}>
                  {pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular'} · {pkg.remainingSessions} restantes{pkg.remainingSessions <= 0 ? ' · Esgotado' : ''}
                </option>
              ))}
            </select>
          </FormField>
          {isEndStatusLocked && <FormField label="Justificativa da correção" htmlFor="package-reason"><textarea id="package-reason" value={packageReason} onChange={(event) => setPackageReason(event.target.value)} disabled={submitting} /></FormField>}
          <Button onClick={savePackage} disabled={submitting || statusDirty}>Salvar pacote</Button>
        </div>
      )}
      {packageHistory.length > 0 && <div className="status-history-box"><b>Histórico de alterações de pacote</b>{packageHistory.map((item) => <div key={item.id}>{packageLabel(item.previousPackageId)} → {packageLabel(item.newPackageId)} · {item.changedBy.name} · {formatHumanDate(extractLocalCivilDate(item.changedAt))} às {extractLocalTimeHHMM(item.changedAt)}{item.reason ? ` · ${item.reason}` : ''}</div>)}</div>}

      {isEndStatusLocked && !modeCorrection ? (
        <div className="form-note" style={{ marginBottom: 14 }}>
          Este atendimento já foi registrado como <b>{STATUS_LABELS[session.status]}</b>. Não é mais
          possível alterar seu status, remarcar ou cancelar a sessão
          {isClinicManager(roleUserCurrent)
            ? ' (use "Corrigir status e saldo" caso seja necessário um ajuste administrativo).'
            : '.'}
        </div>
      ) : canEditStatus ? (
        <>
          {statusDirty && !modeCorrection && <p className="form-note">Para remarcar, salve ou descarte a alteração de status.</p>}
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

          {modeCorrection && (
            <FormField label="Justificativa da correção de status (obrigatória se houver evolução vinculada)" htmlFor="status-correction-reason">
              <textarea
                id="status-correction-reason"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                disabled={submitting}
                maxLength={500}
                placeholder="Informe o motivo da correção"
              />
            </FormField>
          )}

          {!modeCorrection && belongsToSeries && isClinicManager(roleUserCurrent) && (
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
                    {item.reason ? ` · Motivo: ${item.reason}` : ''}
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
