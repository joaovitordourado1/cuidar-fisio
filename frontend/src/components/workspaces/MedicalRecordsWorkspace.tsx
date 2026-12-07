import { useEffect, useState } from 'react';
import type { ApiPendingEvolutionsResponse, ApiSession, AuthProfessional } from '../../types/agenda';
import type { DemoPatient, DemoEvolution } from '../../types/demo';
import { agendaApi } from '../../lib/api';
import { extractLocalCivilDate, formatHumanDate, formatTimeInterval, getInitials } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';

export function MedicalRecordsWorkspace({
  patients: patients,
  evolutions: evolutions,
  sessions = [],
  professional,
  token,
  onOpenPatient: onOpenPatient,
  onOpenEvolution,
  connected = false,
}: {
  patients: DemoPatient[];
  evolutions: DemoEvolution[];
  sessions?: ApiSession[];
  professional?: AuthProfessional;
  token?: string | null;
  onOpenPatient: (id: string) => void;
  onOpenEvolution?: (patientId: string, sessionId: string) => void;
  connected?: boolean;
}) {
  const [pendingApi, setPendingApi] = useState<ApiPendingEvolutionsResponse | null>(null);
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const [pendingRetry, setPendingRetry] = useState(0);

  useEffect(() => {
    let active = true;
    if (!connected || !token) {
      setPendingApi(null);
      setPendingError('');
      setPendingLoading(false);
      return;
    }
    setPendingLoading(true);
    setPendingError('');
    agendaApi
      .listPendingEvolutions(token, { page: pendingPage, limit: 10 })
      .then((res) => {
        if (active) setPendingApi(res);
      })
      .catch(() => {
        if (active) {
          setPendingApi(null);
          setPendingError('Não foi possível consultar os atendimentos pendentes de evolução.');
        }
      })
      .finally(() => {
        if (active) setPendingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [connected, token, pendingPage, pendingRetry]);

  const demoPendingSessions = connected
    ? []
    : sessions.filter((s) => {
        if (s.status !== 'COMPLETED') return false;
        if (professional?.role === 'PARTNER' && s.professionalId !== professional.id) return false;
        return !evolutions.some((ev) => ev.eventId === s.id);
      });

  return (
    <>
      <PageHeader
        eyebrow="Registro clínico"
        title="Prontuários"
        subtitle="Avaliações, evoluções e pendências de fechamento clínico reunidas em um só lugar."
      />
      <div className="notice">
        {connected ? 'Abra a ficha para consultar ou registrar avaliações e evoluções no sistema.' :
          'Demonstração com dados fictícios. Abra uma ficha para experimentar o prontuário.'}
      </div>

      <Panel
        title="Atendimentos realizados pendentes de evolução"
        subtitle={
          connected
            ? pendingApi
              ? `${pendingApi.totalPending} atendimento(s) realizado(s) aguardando evolução`
              : 'Consultando pendências no sistema…'
            : `${demoPendingSessions.length} atendimento(s) realizado(s) aguardando evolução`
        }
      >
        {pendingError ? (
          <div className="detail-section">
            <p className="error" role="alert">
              {pendingError}{' '}
              <Button type="button" onClick={() => setPendingRetry((v) => v + 1)}>
                Tentar novamente
              </Button>
            </p>
          </div>
        ) : connected ? (
          pendingLoading ? (
            <div className="empty">Carregando atendimentos pendentes de evolução…</div>
          ) : pendingApi && pendingApi.items.length > 0 ? (
            <>
              <div className="simple-list">
                {pendingApi.items.map((item) => (
                  <div key={item.sessionId} className="list-row">
                    <div className="avatar">{getInitials(item.patient.name)}</div>
                    <div className="grow">
                      <b>{item.patient.name}</b>
                      <p>
                        {formatHumanDate(item.sessionDate)} · {formatTimeInterval(item.startsAt, item.endsAt, item.timeZone)} · {item.professional.name}
                      </p>
                    </div>
                    {onOpenEvolution && (
                      <Button variant="primary" onClick={() => onOpenEvolution(item.patient.id, item.sessionId)}>
                        Registrar evolução →
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              {(pendingPage > 1 || pendingApi.hasMore) && (
                <div className="section-title" style={{ padding: '12px 20px' }}>
                  <small style={{ color: '#8297a1' }}>Página {pendingApi.page}</small>
                  <div className="inline-actions">
                    <Button disabled={pendingPage <= 1 || pendingLoading} onClick={() => setPendingPage((p) => Math.max(1, p - 1))}>
                      ← Anterior
                    </Button>
                    <Button disabled={!pendingApi.hasMore || pendingLoading} onClick={() => setPendingPage((p) => p + 1)}>
                      Próxima →
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="empty">Nenhum atendimento realizado pendente de evolução no seu escopo.</div>
          )
        ) : demoPendingSessions.length > 0 ? (
          <div className="simple-list">
            {demoPendingSessions.map((s) => {
              const patient = patients.find((p) => p.id === s.patientId);
              const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
              return (
                <div key={s.id} className="list-row">
                  <div className="avatar">{getInitials(patient?.name ?? 'P')}</div>
                  <div className="grow">
                    <b>{patient?.name ?? 'Paciente'}</b>
                    <p>
                      {formatHumanDate(localDate)} · {formatTimeInterval(s.startsAt, s.endsAt, s.timeZone)}
                    </p>
                  </div>
                  {onOpenEvolution && (
                    <Button variant="primary" onClick={() => onOpenEvolution(s.patientId, s.id)}>
                      Registrar evolução →
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty">Nenhum atendimento realizado pendente de evolução.</div>
        )}
      </Panel>

      <div style={{ marginTop: 18 }}>
        <Panel
          title="Prontuários dos pacientes"
          subtitle={connected ? `${patients.length} paciente(s) no sistema` : `${evolutions.length} evolução(ões) demonstrativas`}
        >
          <div className="simple-list">
            {patients.map((p) => (
              <div key={p.id} className="list-row">
                <div className="avatar">{getInitials(p.name)}</div>
                <div className="grow">
                  <b>{p.name}</b>
                  <p>
                    {connected ? 'Consultar prontuário' : `${evolutions.filter((ev) => ev.pid === p.id).length} evolução(ões) · ${p.plan}`}
                  </p>
                </div>
                <Button variant="link" onClick={() => onOpenPatient(p.id)}>
                  Abrir ficha →
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
