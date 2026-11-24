import { useState } from 'react';
import type { Perfil, SessaoApi } from '../../types/agenda';
import type { PacienteDemonstrativo, EvolucaoDemonstrativa, AvaliacaoDemonstrativa } from '../../types/demonstracao';
import { extrairDataCivilLocal, formatarDataLegivel, formatarIntervaloHorario, obterIniciais } from '../../lib/date-time';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { IndicadorStatus } from '../ui/StatusPill';
import { ModalFormularioPaciente } from './ModalFormularioPaciente';

export interface PropriedadesAreaPacientes {
  pacientes: PacienteDemonstrativo[];
  sessoes: SessaoApi[];
  avaliacoes: Record<string, AvaliacaoDemonstrativa>;
  evolucoes: EvolucaoDemonstrativa[];
  perfilUsuario: Perfil;
  aoSalvarPaciente: (paciente: PacienteDemonstrativo) => void;
  aoSalvarAvaliacao: (idPaciente: string, avaliacao: AvaliacaoDemonstrativa) => void;
  aoSalvarEvolucao: (evolucao: EvolucaoDemonstrativa) => void;
}

export function AreaPacientes({
  pacientes,
  sessoes,
  avaliacoes,
  evolucoes,
  perfilUsuario,
  aoSalvarPaciente,
  aoSalvarAvaliacao,
  aoSalvarEvolucao,
}: PropriedadesAreaPacientes) {
  const [consulta, definirConsulta] = useState('');
  const [idPacienteSelecionado, definirIdPacienteSelecionado] = useState<string | null>(null);
  const [aba, definirAba] = useState<'visao' | 'historico' | 'avaliacao' | 'evolucoes'>('visao');
  const [pacienteEmEdicao, definirPacienteEmEdicao] = useState<PacienteDemonstrativo | null>(null);
  const [modalPacienteAberto, definirModalPacienteAberto] = useState(false);

  const pacienteSelecionado = pacientes.find((p) => p.id === idPacienteSelecionado) || null;
  const filtrado = pacientes.filter((p) => p.name.toLowerCase().includes(consulta.toLowerCase()));

  if (pacienteSelecionado) {
    const sessoesPaciente = sessoes
      .filter((s) => s.patientId === pacienteSelecionado.id)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const evolucoesPaciente = evolucoes
      .filter((ev) => ev.pid === pacienteSelecionado.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const avaliacao = avaliacoes[pacienteSelecionado.id];

    return (
      <>
        <Botao
          variante="link"
          className="back"
          onClick={() => definirIdPacienteSelecionado(null)}
        >
          ← Voltar para pacientes
        </Botao>

        <div className="panel">
          <div className="detail-hero">
            <div className="avatar">{obterIniciais(pacienteSelecionado.name)}</div>
            <div className="grow">
              <div className="eyebrow">FICHA DO PACIENTE</div>
              <h2>{pacienteSelecionado.name}</h2>
              <p>
                {pacienteSelecionado.plan} · Responsável:{' '}
                {pacienteSelecionado.responsible || 'não informado'}
              </p>
            </div>
            <div className="inline-actions">
              <Botao
                onClick={() => {
                  definirPacienteEmEdicao(pacienteSelecionado);
                  definirModalPacienteAberto(true);
                }}
              >
                Editar cadastro
              </Botao>
            </div>
          </div>

          <div className="tabs">
            {(
              [
                ['visao', 'Visão geral'],
                ['historico', 'Histórico de presença'],
                ['avaliacao', 'Avaliação'],
                ['evolucoes', 'Evoluções'],
              ] as const
            ).map(([chave, rotulo]) => (
              <button
                key={chave}
                type="button"
                className={`tab ${aba === chave ? 'active' : ''}`.trim()}
                onClick={() => definirAba(chave)}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        {aba === 'visao' && (
          <div className="detail-wrap">
            <div className="panel detail-section">
              <h3>Dados do paciente</h3>
              <p className="section-caption">Informações de cadastro.</p>
              <div className="detail-row">
                <span>Nascimento</span>
                <b>{formatarDataLegivel(pacienteSelecionado.birth)}</b>
              </div>
              <div className="detail-row">
                <span>CPF</span>
                <b>{pacienteSelecionado.cpf || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Telefone</span>
                <b>{pacienteSelecionado.phone || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Endereço</span>
                <b>{pacienteSelecionado.address || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Responsável</span>
                <b>{pacienteSelecionado.responsible || 'Não informado'}</b>
              </div>
            </div>

            <div className="panel detail-section">
              <h3>Pacote atual</h3>
              <p className="section-caption">Acompanhamento das sessões.</p>
              <div className="balance-box">
                Sessões utilizadas
                <strong>
                  {pacienteSelecionado.used} <small>de {pacienteSelecionado.total}</small>
                </strong>
                <div className="bar">
                  <i
                    style={{
                      width: `${Math.min(100, (pacienteSelecionado.used / pacienteSelecionado.total) * 100)}%`,
                    }}
                  />
                </div>
                <small>
                  {Math.max(0, pacienteSelecionado.total - pacienteSelecionado.used)} sessões restantes
                  {perfilUsuario === 'ADMIN'
                    ? pacienteSelecionado.paid
                      ? ' · Pago'
                      : ' · Pagamento pendente'
                    : ''}
                </small>
              </div>
            </div>
          </div>
        )}

        {aba === 'historico' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <h3>Histórico de presença</h3>
            <p className="section-caption">
              Todas as sessões registradas na agenda, inclusive canceladas no histórico.
            </p>
            <div className="timeline">
              {sessoesPaciente.length > 0 ? (
                sessoesPaciente.map((s) => {
                  const dataLocal = extrairDataCivilLocal(s.startsAt, s.timeZone);
                  return (
                    <div key={s.id} className="timeline-item">
                      <div className="timeline-date">
                        {formatarDataLegivel(dataLocal)}
                        <br />
                        {formatarIntervaloHorario(s.startsAt, s.endsAt, s.timeZone)}
                      </div>
                      <div className="timeline-main">
                        <b>Atendimento agendado</b>
                        <p>Fuso: {s.timeZone}</p>
                        <IndicadorStatus status={s.status} />
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="empty">Nenhum atendimento registrado para este paciente.</div>
              )}
            </div>
          </div>
        )}

        {aba === 'avaliacao' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <h3>Avaliação inicial</h3>
            <p className="section-caption">Ficha estruturada com marcações rápidas.</p>
            {avaliacao ? (
              <div className="clinical-grid">
                <div className="clinical-card">
                  <h4>Triagem rápida</h4>
                  <div className="detail-row">
                    <span>Data</span>
                    <b>{formatarDataLegivel(avaliacao.date)}</b>
                  </div>
                  <div className="detail-row">
                    <span>Prematuridade</span>
                    <b>{avaliacao.prem}</b>
                  </div>
                  <div className="detail-row">
                    <span>Crise convulsiva</span>
                    <b>{avaliacao.conv}</b>
                  </div>
                </div>
                <div className="clinical-card">
                  <h4>Queixa e objetivos</h4>
                  <p>{avaliacao.complaint}</p>
                  <p>{avaliacao.goals}</p>
                </div>
              </div>
            ) : (
              <div className="empty">
                Nenhuma avaliação cadastrada.{' '}
                <Botao
                  variante="link"
                  onClick={() =>
                    aoSalvarAvaliacao(pacienteSelecionado.id, {
                      date: new Date().toISOString().slice(0, 10),
                      prem: 'Não',
                      conv: 'Não',
                      complaint: 'Avaliação motora e funcional inicial.',
                      history: 'Paciente em acompanhamento regular.',
                      goals: 'Ganho de equilíbrio e coordenação.',
                      notes: '',
                    })
                  }
                >
                  Criar avaliação padrão →
                </Botao>
              </div>
            )}
          </div>
        )}

        {aba === 'evolucoes' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <div className="section-title">
              <div>
                <h3>Evoluções clínicas</h3>
                <p className="section-caption">Registros em ordem cronológica.</p>
              </div>
              <Botao
                variante="primary"
                onClick={() =>
                  aoSalvarEvolucao({
                    id: Math.random().toString(36).slice(2, 10),
                    pid: pacienteSelecionado.id,
                    date: new Date().toISOString().slice(0, 10),
                    text: 'Atividades de equilíbrio e mobilidade funcional com boa resposta.',
                    professional: 'Profissional Demo',
                  })
                }
              >
                ＋ Nova evolução rápida
              </Botao>
            </div>
            {evolucoesPaciente.length > 0 ? (
              evolucoesPaciente.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div className="timeline-date">{formatarDataLegivel(ev.date)}</div>
                  <div className="timeline-main">
                    <b>{ev.professional}</b>
                    <p>{ev.text}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty">Nenhuma evolução registrada.</div>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        sobretitulo="Cuidado contínuo"
        titulo="Pacientes"
        subtitulo="Os detalhes de cada história, sempre por perto."
        acao={
          <Botao
            variante="primary"
            onClick={() => {
              definirPacienteEmEdicao(null);
              definirModalPacienteAberto(true);
            }}
          >
            ＋ Novo paciente
          </Botao>
        }
      />

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input
          className="search"
          placeholder="⌕  Buscar paciente pelo nome"
          value={consulta}
          onChange={(e) => definirConsulta(e.target.value)}
        />
      </div>

      <Painel
        titulo="Pacientes em acompanhamento"
        subtitulo={`${pacientes.length} paciente(s) na base`}
      >
        <div className="simple-list">
          {filtrado.length > 0 ? (
            filtrado.map((p) => (
              <div key={p.id} className="list-row">
                <div className="avatar">{obterIniciais(p.name)}</div>
                <div className="grow">
                  <b>{p.name}</b>
                  <p>
                    {p.responsible || 'Sem responsável informado'} · {p.plan}
                  </p>
                  <div className="progress" style={{ maxWidth: 200 }}>
                    <i style={{ width: `${Math.min(100, (p.used / p.total) * 100)}%` }} />
                  </div>
                </div>
                <IndicadorStatus rotulo={`${p.used}/${p.total} sessões`} tom="blue" />
                <Botao variante="link" onClick={() => definirIdPacienteSelecionado(p.id)}>
                  Ver ficha →
                </Botao>
              </div>
            ))
          ) : (
            <div className="empty">Nenhum paciente encontrado.</div>
          )}
        </div>
      </Painel>

      {modalPacienteAberto && (
        <ModalFormularioPaciente
          initial={pacienteEmEdicao}
          onClose={() => definirModalPacienteAberto(false)}
          onSave={(p) => {
            aoSalvarPaciente(p);
            definirModalPacienteAberto(false);
          }}
        />
      )}
    </>
  );
}
