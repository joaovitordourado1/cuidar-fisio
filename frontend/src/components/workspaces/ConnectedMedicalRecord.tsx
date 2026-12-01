import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { clinicalApi, ApiClientError } from '../../lib/api';
import { extractLocalCivilDate, formatHumanDate } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

type ClinicalHistory = Awaited<ReturnType<typeof clinicalApi.loadHistory>>;
const today = () => extractLocalCivilDate(new Date().toISOString(), 'America/Fortaleza');

function message(error: unknown) {
  if (error instanceof ApiClientError) {
    return error.details.length ? error.details.map((d) => d.message).join(' ') : error.message;
  }
  return 'Não foi possível comunicar com a API.';
}

export function ConnectedMedicalRecord({ token, patientId, tab }: {
  token: string; patientId: string; tab: 'avaliacao' | 'evolucoes';
}) {
  const [history, setHistory] = useState<ClinicalHistory | null>(null);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [notice, setNotice] = useState('');
  const [rev, setRevision] = useState(0);
  const [type, setType] = useState<'MOTOR' | 'RESPIRATORY'>('MOTOR');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let isActive = true;
    setHistory(null);
    setError('');
    clinicalApi.loadHistory(token, patientId)
      .then((data) => { if (isActive) setHistory(data); })
      .catch((failure) => { if (isActive) setError(message(failure)); });
    return () => { isActive = false; };
  }, [token, patientId, rev]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (field: string) => String(data.get(field) ?? '').trim();
    setSubmitError('');
    setNotice('');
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
      form.reset();
      setNotice('Registro salvo no prontuário.');
      setRevision((previous) => previous + 1);
    } catch (failure) {
      setSubmitError(message(failure));
    } finally {
      setSaving(false);
    }
  }

  const items = history ? [
    ...history.assessments.map((a) => ({
      id: a.id, data: a.assessmentDate, createdAt: a.createdAt, author: a.author.name,
      title: a.type === 'MOTOR' ? 'Avaliação motora' : 'Avaliação respiratória',
      lines: [a.complaint, a.history, a.goals, ...Object.entries(a.specific).map(([key, value]) => {
        const labels: Record<string, string> = { movement: 'Movimento', balance: 'Equilíbrio', pattern: 'Padrão', effort: 'Esforço' };
        return value ? `${labels[key] ?? key}: ${value}` : '';
      })],
    })),
    ...history.evolutions.map((e) => ({
      id: e.id, data: e.evolutionDate, createdAt: e.createdAt, author: e.author.name,
      title: 'Evolução', lines: [e.notes],
    })),
  ].sort((a, b) => b.data.localeCompare(a.data) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)) : [];

  return (
    <section className="panel detail-section prontuario-conectado" aria-busy={!history && !error}>
      <h3>{tab === 'avaliacao' ? 'Nova avaliação clínica' : 'Nova evolução'}</h3>
      {error ? <p role="alert" className="error">{error}</p> : !history ? <p role="status">Carregando prontuário…</p> : (
        <>
          {tab === 'evolucoes' && !history.sessions.length ? (
            <p className="notice">Não há atendimentos disponíveis para vincular uma evolução.</p>
          ) : (
            <form onSubmit={save} key={tab}>
              <div className="form-grid">
                <FormField label="Data do registro" htmlFor="clinica-data">
                  <input id="clinica-data" type="date" name="date" defaultValue={today()} required />
                </FormField>
                {tab === 'avaliacao' ? (
                  <>
                    <FormField label="Modelo" htmlFor="clinica-tipo">
                      <select id="clinica-tipo" value={type} onChange={(e) => setType(e.target.value === 'MOTOR' ? 'MOTOR' : 'RESPIRATORY')}>
                        <option value="MOTOR">Motor</option><option value="RESPIRATORY">Respiratório</option>
                      </select>
                    </FormField>
                    <FormField label="Queixa principal" htmlFor="clinica-queixa" fullWidth>
                      <textarea id="clinica-queixa" name="complaint" maxLength={2000} required />
                    </FormField>
                    <FormField label="História clínica" htmlFor="clinica-historia">
                      <textarea id="clinica-historia" name="history" maxLength={2000} />
                    </FormField>
                    <FormField label="Objetivos" htmlFor="clinica-objetivos">
                      <textarea id="clinica-objetivos" name="goals" maxLength={2000} />
                    </FormField>
                    <FormField label={type === 'MOTOR' ? 'Movimento' : 'Padrão respiratório'} htmlFor="clinica-especifico1">
                      <input id="clinica-especifico1" name="specific1" key={type} maxLength={2000} />
                    </FormField>
                    <FormField label={type === 'MOTOR' ? 'Equilíbrio' : 'Esforço respiratório'} htmlFor="clinica-especifico2">
                      <input id="clinica-especifico2" name="specific2" key={type} maxLength={2000} />
                    </FormField>
                  </>
                ) : (
                  <>
                    <FormField label="Atendimento" htmlFor="clinica-sessao">
                      <select id="clinica-sessao" name="sessionId" required defaultValue="">
                        <option value="" disabled>Selecione um atendimento</option>
                        {history.sessions.map((s) => (
                          <option key={s.id} value={s.id}>{new Date(s.startsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: s.timeZone })}</option>
                        ))}
                      </select>
                    </FormField>
                    <FormField label="Evolução da sessão" htmlFor="clinica-notas" fullWidth>
                      <textarea id="clinica-notas" name="notes" maxLength={2000} required />
                    </FormField>
                  </>
                )}
              </div>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Salvando…' : tab === 'avaliacao' ? 'Salvar avaliação' : 'Salvar evolução'}
              </Button>
            </form>
          )}
          {submitError && <p role="alert" className="error">{submitError}</p>}
          <h3 className="prontuario-historico-titulo">Histórico clínico</h3>
          {items.length === 0 && <p>Nenhum registro clínico.</p>}
          {items.map((item) => (
            <article key={item.id} className="timeline-item">
              <div className="timeline-date">{formatHumanDate(item.data)}</div>
              <div className="timeline-main">
                <b>{item.title} · {item.author}</b>
                {item.lines.filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
              </div>
            </article>
          ))}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
