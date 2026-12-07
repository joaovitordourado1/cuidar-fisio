import { useState, type FormEvent } from 'react';
import type { ApiSession, AuthProfessional } from '../../types/agenda';
import type { DemoAssessment, DemoEvolution } from '../../types/demo';
import { clinicalDraftKey, type ClinicalDraftStore } from '../../lib/clinical-drafts';
import { extractLocalCivilDate, formatHumanDate, formatTimeInterval, generateLocalId } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

export function DemoMedicalRecord({ patientId, tab, drafts, sessions, professional, assessment, evolutions, onSaveAssessment, onSaveEvolution, birthDate, initialSessionId }: {
  patientId: string; tab: 'avaliacao' | 'evolucoes' | 'historico_clinico'; drafts: ClinicalDraftStore; sessions: ApiSession[];
  professional: AuthProfessional; assessment?: DemoAssessment; evolutions: DemoEvolution[]; birthDate?: string;
  initialSessionId?: string | null;
  onSaveAssessment: (patientId: string, assessment: DemoAssessment) => void;
  onSaveEvolution: (evolution: DemoEvolution) => void;
}) {
  const modelKey = clinicalDraftKey(patientId, `demo-${professional.id}-model`);
  const [type, setType] = useState<'MOTOR' | 'RESPIRATORY'>(drafts.get(modelKey)?.value === 'RESPIRATORY' ? 'RESPIRATORY' : 'MOTOR');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const draftKey = clinicalDraftKey(patientId, `demo-${professional.id}-${tab}`, tab === 'avaliacao' ? type : '');
  const draft = drafts.get(draftKey);
  const eligibleSessions = sessions.filter((item) => item.patientId === patientId && item.status === 'COMPLETED' && (professional.role === 'USER' || item.professionalId === professional.id));
  const today = extractLocalCivilDate(new Date().toISOString());

  function rememberDraft(form: HTMLFormElement) {
    const values: Record<string, string> = {};
    new FormData(form).forEach((value, key) => { values[key] = String(value); });
    drafts.set(draftKey, values);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (field: string) => String(data.get(field) ?? '').trim();
    setError('');
    if (text('date') > today || (birthDate && text('date') < birthDate)) { setError('A data não pode ser futura nem anterior ao nascimento conhecido.'); return; }
    if (tab === 'avaliacao') {
      if (!text('complaint') || (!text('specific1') && !text('specific2'))) {
        setError('Informe a queixa e ao menos um campo específico do modelo.'); return;
      }
      onSaveAssessment(patientId, { type, date: text('date'), prem: '', conv: '', complaint: text('complaint'),
        history: text('history'), goals: text('goals'), notes: '', specific1: text('specific1'), specific2: text('specific2') });
    } else {
      const selected = eligibleSessions.find((item) => item.id === text('sessionId'));
      if (!selected || !text('notes')) { setError('Selecione um atendimento realizado e informe a evolução.'); return; }
      onSaveEvolution({ id: generateLocalId(), pid: patientId, date: text('date'), text: text('notes'), professional: professional.name, eventId: selected.id });
    }
    drafts.delete(draftKey);
    setRevision((value) => value + 1);
  }

  return <section className="panel detail-section prontuario-conectado">
    {tab !== 'historico_clinico' ? (
      <>
        <h3>{tab === 'avaliacao' ? 'Nova avaliação clínica' : 'Nova evolução'}</h3>
        {tab === 'evolucoes' && eligibleSessions.length === 0 ? <p className="notice">Não há atendimentos realizados disponíveis para vincular uma evolução.</p> :
          <form key={`${tab}-${type}-${revision}`} onChange={(event) => rememberDraft(event.currentTarget)} onSubmit={save}>
            <div className="form-grid">
              <FormField label="Data do registro" htmlFor="demo-date"><input id="demo-date" type="date" name="date" min={birthDate || undefined} max={today} defaultValue={draft?.date ?? today} required /></FormField>
              {tab === 'avaliacao' ? <>
                <FormField label="Modelo" htmlFor="demo-model"><select id="demo-model" value={type} onChange={(event) => { const next = event.target.value === 'RESPIRATORY' ? 'RESPIRATORY' : 'MOTOR'; drafts.set(modelKey, { value: next }); setType(next); }}><option value="MOTOR">Motor</option><option value="RESPIRATORY">Respiratório</option></select></FormField>
                <FormField label="Queixa principal" htmlFor="demo-complaint" fullWidth><textarea id="demo-complaint" name="complaint" defaultValue={draft?.complaint ?? ''} maxLength={2000} required /></FormField>
                <FormField label="História clínica" htmlFor="demo-history"><textarea id="demo-history" name="history" defaultValue={draft?.history ?? ''} maxLength={2000} /></FormField>
                <FormField label="Objetivos" htmlFor="demo-goals"><textarea id="demo-goals" name="goals" defaultValue={draft?.goals ?? ''} maxLength={2000} /></FormField>
                <FormField label={type === 'MOTOR' ? 'Movimento' : 'Padrão respiratório'} htmlFor="demo-specific1"><input id="demo-specific1" name="specific1" defaultValue={draft?.specific1 ?? ''} maxLength={2000} /></FormField>
                <FormField label={type === 'MOTOR' ? 'Equilíbrio' : 'Esforço respiratório'} htmlFor="demo-specific2"><input id="demo-specific2" name="specific2" defaultValue={draft?.specific2 ?? ''} maxLength={2000} /></FormField>
                <p className="form-note">Preencha ao menos um campo específico do modelo selecionado.</p>
              </> : <>
                <FormField label="Atendimento" htmlFor="demo-session"><select id="demo-session" name="sessionId" defaultValue={draft?.sessionId ?? initialSessionId ?? ''} required><option value="" disabled>Selecione um atendimento</option>{eligibleSessions.map((item) => <option key={item.id} value={item.id}>{formatHumanDate(extractLocalCivilDate(item.startsAt, item.timeZone))} · {formatTimeInterval(item.startsAt, item.endsAt, item.timeZone)} · Realizado</option>)}</select></FormField>
                <FormField label="Evolução da sessão" htmlFor="demo-notes" fullWidth><textarea id="demo-notes" name="notes" defaultValue={draft?.notes ?? ''} maxLength={2000} required /></FormField>
              </>}
            </div>
            <div className="inline-actions prontuario-acoes">
              <Button type="submit" variant="primary">{tab === 'avaliacao' ? 'Salvar avaliação' : 'Salvar evolução'}</Button>
              <Button type="button" onClick={() => { drafts.delete(draftKey); setError(''); setRevision((value) => value + 1); }}>Descartar rascunho</Button>
            </div>
          </form>}
        {error && <p className="error" role="alert">{error}</p>}
      </>
    ) : (
      <>
        <h3>Histórico clínico</h3>
        {!assessment && evolutions.length === 0 ? (
          <div className="empty">Nenhum registro clínico.</div>
        ) : (
          <>
            {assessment && <div className="timeline-item"><div className="timeline-date">{formatHumanDate(assessment.date)}</div><div className="timeline-main"><b>{assessment.type === 'RESPIRATORY' ? 'Avaliação respiratória' : 'Avaliação motora'}</b><p>Queixa: {assessment.complaint}</p>{assessment.history && <p>História: {assessment.history}</p>}{assessment.goals && <p>Objetivos: {assessment.goals}</p>}{assessment.specific1 && <p>{assessment.type === 'RESPIRATORY' ? 'Padrão respiratório' : 'Movimento'}: {assessment.specific1}</p>}{assessment.specific2 && <p>{assessment.type === 'RESPIRATORY' ? 'Esforço respiratório' : 'Equilíbrio'}: {assessment.specific2}</p>}</div></div>}
            {evolutions.map((item) => {
              const linked = item.eventId ? sessions.find((s) => s.id === item.eventId) : undefined;
              return <div key={item.id} className="timeline-item"><div className="timeline-date">{formatHumanDate(item.date)}</div><div className="timeline-main"><b>Evolução · {item.professional}</b>{linked && <p>Atendimento: {formatHumanDate(extractLocalCivilDate(linked.startsAt, linked.timeZone))} · {formatTimeInterval(linked.startsAt, linked.endsAt, linked.timeZone)} · {linked.status === 'COMPLETED' ? 'Realizado' : `Status atual: ${linked.status}`}</p>}<p>Evolução: {item.text}</p></div></div>;
            })}
          </>
        )}
      </>
    )}
  </section>;
}
