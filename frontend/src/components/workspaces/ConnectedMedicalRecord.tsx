import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicalApi, ApiClientError } from '../../lib/api';
import { clinicalDraftKey, type ClinicalDraftStore } from '../../lib/clinical-drafts';
import { extractLocalCivilDate, formatHumanDate, formatTimeInterval } from '../../lib/date-time';
import type { AuthProfessional } from '../../types/agenda';
import type { AssessmentMeasurement, ClinicalAssessment, ClinicalEvolution, EvolutionSession } from '../../types/clinical';
import { AssessmentComparison } from './AssessmentComparison';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

const today = () => extractLocalCivilDate(new Date().toISOString(), 'America/Fortaleza');

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Fortaleza',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function message(error: unknown) {
  if (error instanceof ApiClientError) {
    return error.details.length ? error.details.map((d) => d.message).join(' ') : error.message;
  }
  return 'Não foi possível comunicar com o servidor.';
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 404;
}

export function ConnectedMedicalRecord({ token, patientId, tab, drafts, birthDate, professional, initialSessionId }: {
  token: string; patientId: string; tab: 'avaliacao' | 'evolucoes' | 'historico_clinico';
  drafts: ClinicalDraftStore; birthDate?: string; professional?: AuthProfessional;
  initialSessionId?: string | null;
}) {
  const [assessments, setAssessments] = useState<ClinicalAssessment[] | null>(null);
  const [evolutions, setEvolutions] = useState<ClinicalEvolution[] | null>(null);
  const [sessionResult, setSessionResult] = useState<{ items: EvolutionSession[]; hasMore: boolean } | null>(null);
  const [assessmentError, setAssessmentError] = useState('');
  const [evolutionError, setEvolutionError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [assessmentNotFound, setAssessmentNotFound] = useState(false);
  const [evolutionNotFound, setEvolutionNotFound] = useState(false);
  const [sessionNotFound, setSessionNotFound] = useState(false);
  const [assessmentRetry, retryAssessments] = useState(0);
  const [evolutionRetry, retryEvolutions] = useState(0);
  const [sessionRetry, retrySessions] = useState(0);
  const [submitError, setSubmitError] = useState('');
  const [notice, setNotice] = useState('');
  const [rev, setRevision] = useState(0);
  const modelKey = clinicalDraftKey(patientId, 'model');
  const [type, setType] = useState<'MOTOR' | 'RESPIRATORY'>(
    drafts.get(modelKey)?.value === 'RESPIRATORY' ? 'RESPIRATORY' : 'MOTOR',
  );
  const [saving, setSaving] = useState(false);
  const [sessionPage, setSessionPage] = useState(1);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedSession, setSelectedSession] = useState<EvolutionSession | null>(null);
  const [amendingId, setAmendingId] = useState<string | null>(null);
  const [amendError, setAmendError] = useState('');
  const [amendSaving, setAmendSaving] = useState(false);
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [measurements, setMeasurements] = useState<AssessmentMeasurement[]>([]);
  const draftKey = clinicalDraftKey(patientId, tab, tab === 'avaliacao' ? type : '');
  const draft = drafts.get(draftKey);

  function rememberDraft(form: HTMLFormElement) {
    const values: Record<string, string> = {};
    new FormData(form).forEach((value, key) => { values[key] = String(value); });
    const sessionSelect = form.elements.namedItem('sessionId') as HTMLSelectElement | null;
    if (sessionSelect?.value) values.sessionLabel = sessionSelect.selectedOptions[0]?.textContent || 'Atendimento selecionado';
    drafts.set(draftKey, values);
  }

  useEffect(() => {
    let active = true;
    setAssessments(null); setAssessmentError(''); setAssessmentNotFound(false);
    clinicalApi.loadAssessments(token, patientId)
      .then((data) => { if (active) setAssessments(data); })
      .catch((failure) => {
        if (!active) return;
        setAssessmentNotFound(isNotFoundError(failure));
        setAssessmentError(message(failure));
      });
    return () => { active = false; };
  }, [token, patientId, rev, assessmentRetry]);

  useEffect(() => {
    let active = true;
    setEvolutions(null); setEvolutionError(''); setEvolutionNotFound(false);
    clinicalApi.loadEvolutions(token, patientId)
      .then((data) => { if (active) setEvolutions(data); })
      .catch((failure) => {
        if (!active) return;
        setEvolutionNotFound(isNotFoundError(failure));
        setEvolutionError(message(failure));
      });
    return () => { active = false; };
  }, [token, patientId, rev, evolutionRetry]);

  useEffect(() => {
    if (tab !== 'evolucoes') {
      setSessionNotFound(false);
      return;
    }
    let active = true;
    setSessionResult(null); setSessionError(''); setSessionNotFound(false);
    clinicalApi.listEvolutionSessions(token, patientId, { page: sessionPage, fromDate, toDate })
      .then((data) => { if (active) setSessionResult(data); })
      .catch((failure) => {
        if (!active) return;
        setSessionNotFound(isNotFoundError(failure));
        setSessionError(message(failure));
      });
    return () => { active = false; };
  }, [token, patientId, tab, rev, sessionPage, fromDate, toDate, sessionRetry]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (field: string) => String(data.get(field) ?? '').trim();
    setSubmitError('');
    setNotice('');
    if (text('date') > today() || (birthDate && text('date') < birthDate)) {
      setSubmitError('A data não pode ser futura nem anterior ao nascimento conhecido.');
      return;
    }
    setSaving(true);
    try {
      if (tab === 'avaliacao') {
        const cleanMeasurements = measurements
          .map((m) => ({ name: m.name.trim(), value: m.value.trim(), unit: m.unit.trim() }))
          .filter((m) => m.name || m.value || m.unit);
        if (cleanMeasurements.some((m) => !m.name || !m.value || !m.unit)) {
          setSubmitError('Preencha nome, valor e unidade de cada medida adicionada ou remova a linha.');
          setSaving(false);
          return;
        }
        await clinicalApi.createAssessment(token, patientId, {
          type: type,
          templateVersion: 2,
          assessmentDate: text('date'),
          complaint: text('complaint'),
          history: text('history'),
          goals: text('goals'),
          findings: text('findings'),
          limitations: text('limitations'),
          treatmentPlan: text('treatmentPlan'),
          measurements: cleanMeasurements,
          specific: type === 'MOTOR'
            ? { movement: text('specific1'), balance: text('specific2') }
            : { pattern: text('specific1'), effort: text('specific2') },
        });
        setMeasurements([]);
      } else {
        await clinicalApi.createEvolution(token, patientId, {
          sessionId: text('sessionId'), evolutionDate: text('date'), notes: text('notes'),
        });
      }
      drafts.delete(draftKey);
      form.reset();
      setNotice('Registro salvo no prontuário.');
      setRevision((previous) => previous + 1);
    } catch (failure) {
      setSubmitError(message(failure));
    } finally {
      setSaving(false);
    }
  }

  const canAmend = (authorId: string) => !professional || professional.role === 'USER' || professional.id === authorId;

  async function saveAmendment(
    event: FormEvent<HTMLFormElement>,
    kind: 'assessment' | 'evolution',
    record: ClinicalAssessment | ClinicalEvolution,
  ) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (field: string) => String(data.get(field) ?? '').trim();
    setAmendError('');
    const dateValue = text('date');
    if (dateValue > today() || (birthDate && dateValue < birthDate)) {
      setAmendError('A data não pode ser futura nem anterior ao nascimento conhecido.');
      return;
    }
    const reason = text('reason');
    if (reason.length < 3) {
      setAmendError('Informe o motivo da retificação (mínimo 3 caracteres).');
      return;
    }
    setAmendSaving(true);
    try {
      if (kind === 'assessment') {
        const current = record as ClinicalAssessment;
        await clinicalApi.amendAssessment(token, patientId, current.id, {
          expectedVersion: current.version ?? 1,
          reason,
          assessmentDate: dateValue,
          complaint: text('complaint'),
          history: text('history'),
          goals: text('goals'),
          specific: current.type === 'MOTOR'
            ? { movement: text('specific1'), balance: text('specific2') }
            : { pattern: text('specific1'), effort: text('specific2') },
        });
      } else {
        const current = record as ClinicalEvolution;
        await clinicalApi.amendEvolution(token, patientId, current.id, {
          expectedVersion: current.version ?? 1,
          reason,
          evolutionDate: dateValue,
          notes: text('notes'),
        });
      }
      setAmendingId(null);
      setNotice('Retificação registrada preservando o histórico original.');
      setRevision((previous) => previous + 1);
    } catch (failure) {
      setAmendError(message(failure));
    } finally {
      setAmendSaving(false);
    }
  }

  const items = [
    ...(assessments ?? []).map((a) => ({
      kind: 'assessment' as const,
      raw: a,
      id: a.id, data: a.assessmentDate, createdAt: a.createdAt, author: a.author.name, authorId: a.author.id,
      version: a.version ?? 1,
      revisions: a.revisions ?? [],
      title: `${a.type === 'MOTOR' ? 'Avaliação motora' : 'Avaliação respiratória'} · Modelo v${a.templateVersion ?? 1}`,
      lines: [
        `Queixa: ${a.complaint}`,
        a.history ? `História: ${a.history}` : '',
        a.findings ? `Achados: ${a.findings}` : '',
        a.limitations ? `Limitações: ${a.limitations}` : '',
        a.goals ? `Objetivos: ${a.goals}` : '',
        a.treatmentPlan ? `Plano terapêutico: ${a.treatmentPlan}` : '',
        ...(a.measurements ?? []).map((m) => `Medida · ${m.name}: ${m.value} ${m.unit}`),
        ...Object.entries(a.specific).map(([key, value]) => {
          const labels: Record<string, string> = { movement: 'Movimento', balance: 'Equilíbrio', pattern: 'Padrão', effort: 'Esforço' };
          return value ? `${labels[key] ?? key}: ${value}` : '';
        }),
      ],
    })),
    ...(evolutions ?? []).map((e) => ({
      kind: 'evolution' as const,
      raw: e,
      id: e.id, data: e.evolutionDate, createdAt: e.createdAt, author: e.author.name, authorId: e.author.id,
      version: e.version ?? 1,
      revisions: e.revisions ?? [],
      title: 'Evolução',
      lines: [
        `Atendimento: ${formatHumanDate(extractLocalCivilDate(e.session.startsAt, e.session.timeZone))} · ${formatTimeInterval(e.session.startsAt, e.session.endsAt, e.session.timeZone)} · ${e.session.professional.name} · ${e.session.status === 'COMPLETED' ? 'Realizado' : `Status atual: ${e.session.status}`}`,
        e.statusDivergence || e.session.status !== 'COMPLETED'
          ? `Divergência de status: atendimento alterado para ${e.statusDivergence?.currentStatus ?? e.session.status}${e.statusDivergence?.reason ? ` · Justificativa: ${e.statusDivergence.reason}` : ''}. Evolução clínica preservada.`
          : '',
        `Evolução: ${e.notes}`,
      ],
    })),
  ].sort((a, b) => b.data.localeCompare(a.data) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

  const recordUnavailable =
    assessmentNotFound &&
    evolutionNotFound &&
    (tab !== 'evolucoes' || sessionNotFound);

  if (recordUnavailable) {
    return (
      <section className="panel detail-section prontuario-conectado">
        <h3>Prontuário indisponível para este acesso</h3>
        <div className="notice" role="status" style={{ marginTop: 12 }}>
          {professional?.role === 'PARTNER' ? (
            <>
              O prontuário deste paciente fica disponível para fisioterapeutas parceiros apenas
              quando há pelo menos um atendimento próprio não cancelado vinculado ao paciente.
              <br />
              Após agendar ou realizar um atendimento com este paciente, avaliações e evoluções
              ficarão acessíveis aqui.
            </>
          ) : (
            'Prontuário não encontrado ou indisponível para este paciente no momento.'
          )}
        </div>
        <Button
          type="button"
          onClick={() => {
            retryAssessments((v) => v + 1);
            retryEvolutions((v) => v + 1);
            retrySessions((v) => v + 1);
          }}
        >
          Verificar novamente
        </Button>
      </section>
    );
  }

  return (
    <section className="panel detail-section prontuario-conectado" aria-busy={(!assessments && !assessmentError) || (!evolutions && !evolutionError)}>
      {tab !== 'historico_clinico' && (
        <>
          <h3>{tab === 'avaliacao' ? 'Nova avaliação clínica' : 'Nova evolução'}</h3>
          {tab === 'evolucoes' && <div className="filterbar"><FormField label="Atendimentos a partir de" htmlFor="clinical-from"><input id="clinical-from" type="date" value={fromDate} onChange={(e) => { setSessionPage(1); setFromDate(e.target.value); }} /></FormField><FormField label="Atendimentos até" htmlFor="clinical-to"><input id="clinical-to" type="date" value={toDate} onChange={(e) => { setSessionPage(1); setToDate(e.target.value); }} /></FormField></div>}
          {tab === 'evolucoes' && sessionError ? <p role="alert" className="error">Não foi possível consultar atendimentos: {sessionError} <Button type="button" onClick={() => retrySessions((value) => value + 1)}>Tentar novamente atendimentos</Button></p> : tab === 'evolucoes' && !sessionResult ? <p role="status">Carregando atendimentos…</p> : (
            <>
              {tab === 'evolucoes' && !sessionResult?.items.length && !selectedSession && !draft?.sessionId ? (
                <p className="notice">Não há atendimentos disponíveis para vincular uma evolução.</p>
              ) : (
                <form onSubmit={save} onChange={(event) => rememberDraft(event.currentTarget)} key={`${tab}-${type}-${rev}`}>
                  <div className="form-grid">
                    <FormField label="Data do registro" htmlFor="clinica-data">
                      <input id="clinica-data" type="date" name="date" min={birthDate || undefined} max={today()} defaultValue={draft?.date ?? today()} required />
                    </FormField>
                    {tab === 'avaliacao' ? (
                      <>
                        <FormField label="Modelo" htmlFor="clinica-tipo">
                          <select id="clinica-tipo" value={type} onChange={(e) => {
                            const next = e.target.value === 'MOTOR' ? 'MOTOR' : 'RESPIRATORY';
                            drafts.set(modelKey, { value: next });
                            setType(next);
                          }}>
                            <option value="MOTOR">Motor</option><option value="RESPIRATORY">Respiratório</option>
                          </select>
                        </FormField>
                        <FormField label="Queixa principal" htmlFor="clinica-queixa" fullWidth>
                          <textarea id="clinica-queixa" name="complaint" defaultValue={draft?.complaint ?? ''} maxLength={2000} required />
                        </FormField>
                        <FormField label="História clínica" htmlFor="clinica-historia">
                          <textarea id="clinica-historia" name="history" defaultValue={draft?.history ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label="Objetivos" htmlFor="clinica-objetivos">
                          <textarea id="clinica-objetivos" name="goals" defaultValue={draft?.goals ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label="Achados clínicos (opcional)" htmlFor="clinica-achados">
                          <textarea id="clinica-achados" name="findings" defaultValue={draft?.findings ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label="Limitações funcionais (opcional)" htmlFor="clinica-limitacoes">
                          <textarea id="clinica-limitacoes" name="limitations" defaultValue={draft?.limitations ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label="Plano terapêutico (opcional)" htmlFor="clinica-plano" fullWidth>
                          <textarea id="clinica-plano" name="treatmentPlan" defaultValue={draft?.treatmentPlan ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label={type === 'MOTOR' ? 'Movimento' : 'Padrão respiratório'} htmlFor="clinica-especifico1">
                          <input id="clinica-especifico1" name="specific1" defaultValue={draft?.specific1 ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label={type === 'MOTOR' ? 'Equilíbrio' : 'Esforço respiratório'} htmlFor="clinica-especifico2">
                          <input id="clinica-especifico2" name="specific2" defaultValue={draft?.specific2 ?? ''} maxLength={2000} />
                        </FormField>
                        <div className="field full">
                          <div className="inline-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                            <label>Medidas opcionais (nome, valor e unidade)</label>
                            <Button
                              type="button"
                              onClick={() => setMeasurements((prev) => [...prev, { name: '', value: '', unit: '' }])}
                            >
                              ＋ Adicionar medida
                            </Button>
                          </div>
                          {measurements.map((item, idx) => (
                            <div key={idx} className="inline-actions" style={{ marginTop: 8 }}>
                              <input
                                aria-label={`Nome da medida ${idx + 1}`}
                                placeholder="Ex.: Flexão de ombro"
                                value={item.name}
                                maxLength={80}
                                onChange={(e) =>
                                  setMeasurements((prev) => prev.map((m, i) => (i === idx ? { ...m, name: e.target.value } : m)))
                                }
                              />
                              <input
                                aria-label={`Valor da medida ${idx + 1}`}
                                placeholder="Ex.: 120"
                                value={item.value}
                                maxLength={40}
                                onChange={(e) =>
                                  setMeasurements((prev) => prev.map((m, i) => (i === idx ? { ...m, value: e.target.value } : m)))
                                }
                              />
                              <input
                                aria-label={`Unidade da medida ${idx + 1}`}
                                placeholder="Ex.: graus"
                                value={item.unit}
                                maxLength={30}
                                onChange={(e) =>
                                  setMeasurements((prev) => prev.map((m, i) => (i === idx ? { ...m, unit: e.target.value } : m)))
                                }
                              />
                              <Button
                                type="button"
                                onClick={() => setMeasurements((prev) => prev.filter((_, i) => i !== idx))}
                              >
                                Remover
                              </Button>
                            </div>
                          ))}
                        </div>
                        <p className="form-note">Preencha ao menos um campo específico do modelo selecionado. Campos estruturados e medidas são opcionais.</p>
                      </>
                    ) : (
                      <>
                        <FormField label="Atendimento" htmlFor="clinica-sessao">
                          <select id="clinica-sessao" name="sessionId" required defaultValue={draft?.sessionId ?? initialSessionId ?? ''} onChange={(event) => setSelectedSession((sessionResult?.items ?? []).find((item) => item.id === event.target.value) ?? selectedSession)}>
                            <option value="" disabled>Selecione um atendimento</option>
                            {selectedSession && !(sessionResult?.items ?? []).some((item) => item.id === selectedSession.id) && <option value={selectedSession.id}>Selecionado: {formatHumanDate(extractLocalCivilDate(selectedSession.startsAt, selectedSession.timeZone))} · {selectedSession.professional.name}</option>}
                            {!selectedSession && (draft?.sessionId || initialSessionId) && !(sessionResult?.items ?? []).some((item) => item.id === (draft?.sessionId || initialSessionId)) && <option value={draft?.sessionId || initialSessionId || ''}>{draft?.sessionLabel || 'Atendimento selecionado'}</option>}
                            {(sessionResult?.items ?? []).map((s) => (
                              <option key={s.id} value={s.id}>{formatHumanDate(extractLocalCivilDate(s.startsAt, s.timeZone))} · {formatTimeInterval(s.startsAt, s.endsAt, s.timeZone)} · {s.professional.name} · Realizado</option>
                            ))}
                          </select>
                        </FormField>
                        <FormField label="Evolução da sessão" htmlFor="clinica-notas" fullWidth>
                          <textarea id="clinica-notas" name="notes" defaultValue={draft?.notes ?? ''} maxLength={2000} required />
                        </FormField>
                      </>
                    )}
                  </div>
                  {tab === 'evolucoes' && (
                    <div className="toolbar prontuario-paginacao">
                      <Button type="button" disabled={sessionPage === 1 || saving} onClick={() => setSessionPage((page) => page - 1)}>
                        Atendimentos anteriores
                      </Button>
                      <span className="prontuario-pagina">Página {sessionPage}</span>
                      <Button type="button" disabled={!sessionResult?.hasMore || saving} onClick={() => setSessionPage((page) => page + 1)}>
                        Mais atendimentos
                      </Button>
                    </div>
                  )}
                  <div className="inline-actions prontuario-acoes">
                    <Button type="submit" variant="primary" disabled={saving}>
                      {saving ? 'Salvando…' : tab === 'avaliacao' ? 'Salvar avaliação' : 'Salvar evolução'}
                    </Button>
                    <Button type="button" disabled={saving} onClick={() => { drafts.delete(draftKey); setSubmitError(''); setRevision((previous) => previous + 1); }}>
                      Descartar rascunho
                    </Button>
                  </div>
                </form>
              )}
            </>
          )}
          {submitError && <p role="alert" className="error">{submitError}</p>}
          {tab === 'avaliacao' && assessments && assessments.length >= 2 && (
            <AssessmentComparison assessments={assessments} />
          )}
        </>
      )}
      {tab === 'historico_clinico' && <>
      <h3>Histórico clínico</h3>
      {assessmentError && <p role="alert" className="error">Não foi possível carregar avaliações: {assessmentError} <Button type="button" onClick={() => retryAssessments((value) => value + 1)}>Tentar novamente avaliações</Button></p>}
      {evolutionError && <p role="alert" className="error">Não foi possível carregar evoluções: {evolutionError} <Button type="button" onClick={() => retryEvolutions((value) => value + 1)}>Tentar novamente evoluções</Button></p>}
      {((!assessments && !assessmentError) || (!evolutions && !evolutionError)) && <p role="status">Carregando histórico…</p>}
      {assessments && evolutions && items.length === 0 && <p>Nenhum registro clínico.</p>}
      {items.map((item) => (
        <article key={item.id} className="timeline-item">
          <div className="timeline-date">{formatHumanDate(item.data)}</div>
          <div className="timeline-main">
            <b>
              {item.title} · {item.author}
              {item.version > 1 ? ` · v${item.version} (retificado)` : ''}
            </b>
            {item.lines.filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
            <div className="inline-actions" style={{ marginTop: 6 }}>
              {canAmend(item.authorId) && (
                <Button
                  type="button"
                  variant="link"
                  onClick={() => {
                    setAmendError('');
                    setAmendingId(amendingId === item.id ? null : item.id);
                  }}
                >
                  {amendingId === item.id ? 'Cancelar retificação' : 'Retificar'}
                </Button>
              )}
              {item.revisions.length > 1 && (
                <Button
                  type="button"
                  variant="link"
                  onClick={() =>
                    setExpandedHistory((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                >
                  {expandedHistory[item.id]
                    ? 'Ocultar histórico de revisões'
                    : `Ver histórico de revisões (${item.revisions.length})`}
                </Button>
              )}
            </div>

            {amendingId === item.id && (
              <form
                onSubmit={(event) => saveAmendment(event, item.kind, item.raw)}
                style={{ marginTop: 10, padding: 12, borderRadius: 10, background: '#f7fafb', border: '1px solid #dfeaee' }}
              >
                <div className="form-grid">
                  <FormField label="Data do registro" htmlFor={`amend-date-${item.id}`}>
                    <input
                      id={`amend-date-${item.id}`}
                      type="date"
                      name="date"
                      min={birthDate || undefined}
                      max={today()}
                      defaultValue={item.data}
                      required
                    />
                  </FormField>
                  <FormField label="Motivo da retificação" htmlFor={`amend-reason-${item.id}`}>
                    <input
                      id={`amend-reason-${item.id}`}
                      name="reason"
                      minLength={3}
                      maxLength={500}
                      placeholder="Justificativa obrigatória"
                      required
                    />
                  </FormField>
                  {item.kind === 'assessment' ? (() => {
                    const a = item.raw as ClinicalAssessment;
                    return (
                      <>
                        <FormField label="Queixa principal" htmlFor={`amend-complaint-${item.id}`} fullWidth>
                          <textarea id={`amend-complaint-${item.id}`} name="complaint" defaultValue={a.complaint} maxLength={2000} required />
                        </FormField>
                        <FormField label="História clínica" htmlFor={`amend-history-${item.id}`}>
                          <textarea id={`amend-history-${item.id}`} name="history" defaultValue={a.history ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label="Objetivos" htmlFor={`amend-goals-${item.id}`}>
                          <textarea id={`amend-goals-${item.id}`} name="goals" defaultValue={a.goals ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label={a.type === 'MOTOR' ? 'Movimento' : 'Padrão respiratório'} htmlFor={`amend-spec1-${item.id}`}>
                          <input id={`amend-spec1-${item.id}`} name="specific1" defaultValue={a.type === 'MOTOR' ? a.specific.movement ?? '' : a.specific.pattern ?? ''} maxLength={2000} />
                        </FormField>
                        <FormField label={a.type === 'MOTOR' ? 'Equilíbrio' : 'Esforço respiratório'} htmlFor={`amend-spec2-${item.id}`}>
                          <input id={`amend-spec2-${item.id}`} name="specific2" defaultValue={a.type === 'MOTOR' ? a.specific.balance ?? '' : a.specific.effort ?? ''} maxLength={2000} />
                        </FormField>
                      </>
                    );
                  })() : (
                    <FormField label="Evolução da sessão" htmlFor={`amend-notes-${item.id}`} fullWidth>
                      <textarea id={`amend-notes-${item.id}`} name="notes" defaultValue={(item.raw as ClinicalEvolution).notes} maxLength={2000} required />
                    </FormField>
                  )}
                </div>
                {amendError && <p role="alert" className="error">{amendError}</p>}
                <div className="inline-actions">
                  <Button type="submit" variant="primary" disabled={amendSaving}>
                    {amendSaving ? 'Salvando retificação…' : 'Salvar retificação'}
                  </Button>
                </div>
              </form>
            )}

            {item.revisions.length > 1 && expandedHistory[item.id] && (
              <div className="status-history-box" style={{ marginTop: 10 }}>
                <b>Histórico imutável de revisões</b>
                <div className="status-history-list">
                  {item.revisions.map((revision) => (
                    <div key={revision.id} className="status-history-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                      <div>
                        <b>v{revision.version}</b> · {revision.author.name} · {formatDateTime(revision.createdAt)}
                        {revision.version === 1 ? ' · Registro original' : ` · Motivo: ${revision.reason ?? ''}`}
                      </div>
                      {'complaint' in revision ? (
                        <small>Queixa: {revision.complaint}</small>
                      ) : (
                        <small>Evolução: {revision.notes}</small>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </article>
      ))}
      </>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
