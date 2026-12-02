import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicalApi, ApiClientError } from '../../lib/api';
import { clinicalDraftKey, type ClinicalDraftStore } from '../../lib/clinical-drafts';
import { extractLocalCivilDate, formatHumanDate, formatTimeInterval } from '../../lib/date-time';
import type { ClinicalAssessment, ClinicalEvolution, EvolutionSession } from '../../types/clinical';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

const today = () => extractLocalCivilDate(new Date().toISOString(), 'America/Fortaleza');

function message(error: unknown) {
  if (error instanceof ApiClientError) {
    return error.details.length ? error.details.map((d) => d.message).join(' ') : error.message;
  }
  return 'Não foi possível comunicar com a API.';
}

export function ConnectedMedicalRecord({ token, patientId, tab, drafts, birthDate }: {
  token: string; patientId: string; tab: 'avaliacao' | 'evolucoes';
  drafts: ClinicalDraftStore; birthDate?: string;
}) {
  const [assessments, setAssessments] = useState<ClinicalAssessment[] | null>(null);
  const [evolutions, setEvolutions] = useState<ClinicalEvolution[] | null>(null);
  const [sessionResult, setSessionResult] = useState<{ items: EvolutionSession[]; hasMore: boolean } | null>(null);
  const [assessmentError, setAssessmentError] = useState('');
  const [evolutionError, setEvolutionError] = useState('');
  const [sessionError, setSessionError] = useState('');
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
    setAssessments(null); setAssessmentError('');
    clinicalApi.loadAssessments(token, patientId).then((data) => { if (active) setAssessments(data); }).catch((failure) => { if (active) setAssessmentError(message(failure)); });
    return () => { active = false; };
  }, [token, patientId, rev, assessmentRetry]);

  useEffect(() => {
    let active = true;
    setEvolutions(null); setEvolutionError('');
    clinicalApi.loadEvolutions(token, patientId).then((data) => { if (active) setEvolutions(data); }).catch((failure) => { if (active) setEvolutionError(message(failure)); });
    return () => { active = false; };
  }, [token, patientId, rev, evolutionRetry]);

  useEffect(() => {
    if (tab !== 'evolucoes') return;
    let active = true;
    setSessionResult(null); setSessionError('');
    clinicalApi.listEvolutionSessions(token, patientId, { page: sessionPage, fromDate, toDate }).then((data) => { if (active) setSessionResult(data); }).catch((failure) => { if (active) setSessionError(message(failure)); });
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
        await clinicalApi.createAssessment(token, patientId, {
          type: type, assessmentDate: text('date'), complaint: text('complaint'),
          history: text('history'), goals: text('goals'),
          specific: type === 'MOTOR'
            ? { movement: text('specific1'), balance: text('specific2') }
            : { pattern: text('specific1'), effort: text('specific2') },
        });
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

  const items = [
    ...(assessments ?? []).map((a) => ({
      id: a.id, data: a.assessmentDate, createdAt: a.createdAt, author: a.author.name,
      title: a.type === 'MOTOR' ? 'Avaliação motora' : 'Avaliação respiratória',
      lines: [`Queixa: ${a.complaint}`, a.history ? `História: ${a.history}` : '', a.goals ? `Objetivos: ${a.goals}` : '', ...Object.entries(a.specific).map(([key, value]) => {
        const labels: Record<string, string> = { movement: 'Movimento', balance: 'Equilíbrio', pattern: 'Padrão', effort: 'Esforço' };
        return value ? `${labels[key] ?? key}: ${value}` : '';
      })],
    })),
    ...(evolutions ?? []).map((e) => ({
      id: e.id, data: e.evolutionDate, createdAt: e.createdAt, author: e.author.name,
      title: 'Evolução', lines: [`Atendimento: ${formatHumanDate(extractLocalCivilDate(e.session.startsAt, e.session.timeZone))} · ${formatTimeInterval(e.session.startsAt, e.session.endsAt, e.session.timeZone)} · ${e.session.professional.name} · ${e.session.status === 'COMPLETED' ? 'Realizado' : `Status atual: ${e.session.status}`}`, `Evolução: ${e.notes}`],
    })),
  ].sort((a, b) => b.data.localeCompare(a.data) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

  return (
    <section className="panel detail-section prontuario-conectado" aria-busy={(!assessments && !assessmentError) || (!evolutions && !evolutionError)}>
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
                    <FormField label={type === 'MOTOR' ? 'Movimento' : 'Padrão respiratório'} htmlFor="clinica-especifico1">
                      <input id="clinica-especifico1" name="specific1" defaultValue={draft?.specific1 ?? ''} maxLength={2000} />
                    </FormField>
                    <FormField label={type === 'MOTOR' ? 'Equilíbrio' : 'Esforço respiratório'} htmlFor="clinica-especifico2">
                      <input id="clinica-especifico2" name="specific2" defaultValue={draft?.specific2 ?? ''} maxLength={2000} />
                    </FormField>
                    <p className="form-note">Preencha ao menos um campo específico do modelo selecionado.</p>
                  </>
                ) : (
                  <>
                    <FormField label="Atendimento" htmlFor="clinica-sessao">
                      <select id="clinica-sessao" name="sessionId" required defaultValue={draft?.sessionId ?? ''} onChange={(event) => setSelectedSession((sessionResult?.items ?? []).find((item) => item.id === event.target.value) ?? selectedSession)}>
                        <option value="" disabled>Selecione um atendimento</option>
                        {selectedSession && !(sessionResult?.items ?? []).some((item) => item.id === selectedSession.id) && <option value={selectedSession.id}>Selecionado: {formatHumanDate(extractLocalCivilDate(selectedSession.startsAt, selectedSession.timeZone))} · {selectedSession.professional.name}</option>}
                        {!selectedSession && draft?.sessionId && !(sessionResult?.items ?? []).some((item) => item.id === draft.sessionId) && <option value={draft.sessionId}>{draft.sessionLabel || 'Atendimento selecionado'}</option>}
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
              {tab === 'evolucoes' && <div className="toolbar"><Button type="button" disabled={sessionPage === 1 || saving} onClick={() => setSessionPage((page) => page - 1)}>Atendimentos anteriores</Button><span>Página {sessionPage}</span><Button type="button" disabled={!sessionResult?.hasMore || saving} onClick={() => setSessionPage((page) => page + 1)}>Mais atendimentos</Button></div>}
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Salvando…' : tab === 'avaliacao' ? 'Salvar avaliação' : 'Salvar evolução'}
              </Button>
              <Button type="button" disabled={saving} onClick={() => { drafts.delete(draftKey); setSubmitError(''); setRevision((previous) => previous + 1); }}>Descartar rascunho</Button>
            </form>
          )}
        </>
      )}
      {submitError && <p role="alert" className="error">{submitError}</p>}
      <h3 className="prontuario-historico-titulo">Histórico clínico</h3>
      {assessmentError && <p role="alert" className="error">Não foi possível carregar avaliações: {assessmentError} <Button type="button" onClick={() => retryAssessments((value) => value + 1)}>Tentar novamente avaliações</Button></p>}
      {evolutionError && <p role="alert" className="error">Não foi possível carregar evoluções: {evolutionError} <Button type="button" onClick={() => retryEvolutions((value) => value + 1)}>Tentar novamente evoluções</Button></p>}
      {((!assessments && !assessmentError) || (!evolutions && !evolutionError)) && <p role="status">Carregando histórico…</p>}
      {assessments && evolutions && items.length === 0 && <p>Nenhum registro clínico.</p>}
      {items.map((item) => <article key={item.id} className="timeline-item"><div className="timeline-date">{formatHumanDate(item.data)}</div><div className="timeline-main"><b>{item.title} · {item.author}</b>{item.lines.filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}</div></article>)}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
