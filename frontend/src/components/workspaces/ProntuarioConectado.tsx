import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiClinica, ErroClienteApi } from '../../lib/api';
import { extrairDataCivilLocal, formatarDataLegivel } from '../../lib/date-time';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';

type Historico = Awaited<ReturnType<typeof apiClinica.carregarHistorico>>;
const hoje = () => extrairDataCivilLocal(new Date().toISOString(), 'America/Fortaleza');

function mensagem(erro: unknown) {
  if (erro instanceof ErroClienteApi) {
    return erro.details.length ? erro.details.map((d) => d.message).join(' ') : erro.message;
  }
  return 'Não foi possível comunicar com a API.';
}

export function ProntuarioConectado({ token, idPaciente, aba }: {
  token: string; idPaciente: string; aba: 'avaliacao' | 'evolucoes';
}) {
  const [historico, definirHistorico] = useState<Historico | null>(null);
  const [erro, definirErro] = useState('');
  const [erroEnvio, definirErroEnvio] = useState('');
  const [aviso, definirAviso] = useState('');
  const [rev, definirRev] = useState(0);
  const [tipo, definirTipo] = useState<'MOTOR' | 'RESPIRATORY'>('MOTOR');
  const [salvando, definirSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    definirHistorico(null);
    definirErro('');
    apiClinica.carregarHistorico(token, idPaciente)
      .then((data) => { if (ativo) definirHistorico(data); })
      .catch((falha) => { if (ativo) definirErro(mensagem(falha)); });
    return () => { ativo = false; };
  }, [token, idPaciente, rev]);

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const dados = new FormData(form);
    const texto = (campo: string) => String(dados.get(campo) ?? '').trim();
    definirErroEnvio('');
    definirAviso('');
    definirSalvando(true);
    try {
      if (aba === 'avaliacao') {
        await apiClinica.criarAvaliacao(token, idPaciente, {
          type: tipo, assessmentDate: texto('date'), complaint: texto('complaint'),
          history: texto('history'), goals: texto('goals'),
          specific: tipo === 'MOTOR'
            ? { movement: texto('specific1'), balance: texto('specific2') }
            : { pattern: texto('specific1'), effort: texto('specific2') },
        });
      } else {
        await apiClinica.criarEvolucao(token, idPaciente, {
          sessionId: texto('sessionId'), evolutionDate: texto('date'), notes: texto('notes'),
        });
      }
      form.reset();
      definirAviso('Registro salvo no prontuário.');
      definirRev((anterior) => anterior + 1);
    } catch (falha) {
      definirErroEnvio(mensagem(falha));
    } finally {
      definirSalvando(false);
    }
  }

  const itens = historico ? [
    ...historico.avaliacoes.map((a) => ({
      id: a.id, data: a.assessmentDate, criado: a.createdAt, autor: a.author.name,
      titulo: a.type === 'MOTOR' ? 'Avaliação motora' : 'Avaliação respiratória',
      linhas: [a.complaint, a.history, a.goals, ...Object.entries(a.specific).map(([chave, valor]) => {
        const rotulos: Record<string, string> = { movement: 'Movimento', balance: 'Equilíbrio', pattern: 'Padrão', effort: 'Esforço' };
        return valor ? `${rotulos[chave] ?? chave}: ${valor}` : '';
      })],
    })),
    ...historico.evolucoes.map((e) => ({
      id: e.id, data: e.evolutionDate, criado: e.createdAt, autor: e.author.name,
      titulo: 'Evolução', linhas: [e.notes],
    })),
  ].sort((a, b) => b.data.localeCompare(a.data) || b.criado.localeCompare(a.criado) || b.id.localeCompare(a.id)) : [];

  return (
    <section className="panel detail-section prontuario-conectado" aria-busy={!historico && !erro}>
      <h3>{aba === 'avaliacao' ? 'Nova avaliação clínica' : 'Nova evolução'}</h3>
      {erro ? <p role="alert" className="error">{erro}</p> : !historico ? <p role="status">Carregando prontuário…</p> : (
        <>
          {aba === 'evolucoes' && !historico.sessoes.length ? (
            <p className="notice">Não há atendimentos disponíveis para vincular uma evolução.</p>
          ) : (
            <form onSubmit={salvar} key={aba}>
              <div className="form-grid">
                <CampoFormulario rotulo="Data do registro" htmlFor="clinica-data">
                  <input id="clinica-data" type="date" name="date" defaultValue={hoje()} required />
                </CampoFormulario>
                {aba === 'avaliacao' ? (
                  <>
                    <CampoFormulario rotulo="Modelo" htmlFor="clinica-tipo">
                      <select id="clinica-tipo" value={tipo} onChange={(e) => definirTipo(e.target.value === 'MOTOR' ? 'MOTOR' : 'RESPIRATORY')}>
                        <option value="MOTOR">Motor</option><option value="RESPIRATORY">Respiratório</option>
                      </select>
                    </CampoFormulario>
                    <CampoFormulario rotulo="Queixa principal" htmlFor="clinica-queixa" larguraTotal>
                      <textarea id="clinica-queixa" name="complaint" maxLength={2000} required />
                    </CampoFormulario>
                    <CampoFormulario rotulo="História clínica" htmlFor="clinica-historia">
                      <textarea id="clinica-historia" name="history" maxLength={2000} />
                    </CampoFormulario>
                    <CampoFormulario rotulo="Objetivos" htmlFor="clinica-objetivos">
                      <textarea id="clinica-objetivos" name="goals" maxLength={2000} />
                    </CampoFormulario>
                    <CampoFormulario rotulo={tipo === 'MOTOR' ? 'Movimento' : 'Padrão respiratório'} htmlFor="clinica-especifico1">
                      <input id="clinica-especifico1" name="specific1" key={tipo} maxLength={2000} />
                    </CampoFormulario>
                    <CampoFormulario rotulo={tipo === 'MOTOR' ? 'Equilíbrio' : 'Esforço respiratório'} htmlFor="clinica-especifico2">
                      <input id="clinica-especifico2" name="specific2" key={tipo} maxLength={2000} />
                    </CampoFormulario>
                  </>
                ) : (
                  <>
                    <CampoFormulario rotulo="Atendimento" htmlFor="clinica-sessao">
                      <select id="clinica-sessao" name="sessionId" required defaultValue="">
                        <option value="" disabled>Selecione um atendimento</option>
                        {historico.sessoes.map((s) => (
                          <option key={s.id} value={s.id}>{new Date(s.startsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: s.timeZone })}</option>
                        ))}
                      </select>
                    </CampoFormulario>
                    <CampoFormulario rotulo="Evolução da sessão" htmlFor="clinica-notas" larguraTotal>
                      <textarea id="clinica-notas" name="notes" maxLength={2000} required />
                    </CampoFormulario>
                  </>
                )}
              </div>
              <Botao type="submit" variante="primary" disabled={salvando}>
                {salvando ? 'Salvando…' : aba === 'avaliacao' ? 'Salvar avaliação' : 'Salvar evolução'}
              </Botao>
            </form>
          )}
          {erroEnvio && <p role="alert" className="error">{erroEnvio}</p>}
          <h3 className="prontuario-historico-titulo">Histórico clínico</h3>
          {itens.length === 0 && <p>Nenhum registro clínico.</p>}
          {itens.map((item) => (
            <article key={item.id} className="timeline-item">
              <div className="timeline-date">{formatarDataLegivel(item.data)}</div>
              <div className="timeline-main">
                <b>{item.titulo} · {item.autor}</b>
                {item.linhas.filter(Boolean).map((linha, i) => <p key={i}>{linha}</p>)}
              </div>
            </article>
          ))}
        </>
      )}
      {aviso && <p role="status">{aviso}</p>}
    </section>
  );
}
