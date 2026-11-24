import React, { useMemo, useState } from 'react';
import type { SessaoApi, Perfil } from '../../types/agenda';
import {
  extrairDataCivilLocal,
  formatarDataLegivel,
  formatarIntervaloHorario,
  obterIniciais,
} from '../../lib/date-time';
import { ROTULOS_STATUS } from '../../lib/status';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';
import { JanelaModal } from '../ui/ModalDialog';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { CartaoIndicador } from '../ui/StatCard';
import { IndicadorStatus } from '../ui/StatusPill';

export interface PacienteDemonstrativo {
  id: string;
  name: string;
  birth: string;
  cpf: string;
  phone: string;
  responsible: string;
  address: string;
  plan: 'Particular' | 'Convênio';
  used: number;
  total: number;
  paid: boolean;
}

export interface AvaliacaoDemonstrativa {
  date: string;
  prem: string;
  conv: string;
  complaint: string;
  history: string;
  goals: string;
  notes: string;
}

export interface EvolucaoDemonstrativa {
  id: string;
  pid: string;
  date: string;
  text: string;
  professional: string;
  eventId?: string | null;
}

export interface LancamentoDemonstrativo {
  id: string;
  date: string;
  pid?: string;
  description: string;
  kind:
    | 'Particular / clínica'
    | 'Particular / domicílio'
    | 'Clínica / convênio'
    | 'Repasse da clínica';
  method: 'Pix' | 'Dinheiro' | 'Cartão' | 'Repasse da clínica';
  value: number;
  status: 'Previsto' | 'Pendente' | 'Recebido';
  professional: string;
}

export const PACIENTES_DEMONSTRATIVOS_INICIAIS: PacienteDemonstrativo[] = [
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Paciente Exemplo',
    birth: '2019-08-12',
    cpf: '000.000.000-00',
    phone: '(74) 99999-0101',
    responsible: 'Mariana Martins',
    address: 'Irecê - BA',
    plan: 'Convênio',
    used: 6,
    total: 10,
    paid: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333334',
    name: 'Miguel Ferreira',
    birth: '2018-03-05',
    cpf: '000.000.000-01',
    phone: '(74) 99999-0102',
    responsible: 'Juliana Ferreira',
    address: 'Irecê - BA',
    plan: 'Particular',
    used: 4,
    total: 10,
    paid: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333335',
    name: 'Clara Oliveira',
    birth: '2020-06-20',
    cpf: '000.000.000-02',
    phone: '(74) 99999-0103',
    responsible: 'Fernanda Oliveira',
    address: 'Irecê - BA',
    plan: 'Convênio',
    used: 8,
    total: 10,
    paid: false,
  },
];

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
  pacientes: pacientes,
  sessoes: sessoes,
  avaliacoes: avaliacoes,
  evolucoes: evolucoes,
  perfilUsuario: perfilUsuario,
  aoSalvarPaciente: aoSalvarPaciente,
  aoSalvarAvaliacao: aoSalvarAvaliacao,
  aoSalvarEvolucao: aoSalvarEvolucao,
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

function ModalFormularioPaciente({
  initial: inicial,
  onClose: aoFechar,
  onSave: aoSalvar,
}: {
  initial: PacienteDemonstrativo | null;
  onClose: () => void;
  onSave: (paciente: PacienteDemonstrativo) => void;
}) {
  const [nome, definirNome] = useState(inicial?.name || '');
  const [nascimento, definirNascimento] = useState(inicial?.birth || '');
  const [cpf, definirCpf] = useState(inicial?.cpf || '');
  const [telefone, definirTelefone] = useState(inicial?.phone || '');
  const [responsavel, definirResponsavel] = useState(inicial?.responsible || '');
  const [endereco, definirEndereco] = useState(inicial?.address || '');
  const [plano, definirPlano] = useState<'Particular' | 'Convênio'>(inicial?.plan || 'Particular');
  const [pago, definirPago] = useState(Boolean(inicial?.paid));
  const [erro, definirErro] = useState('');

  const enviarFormulario = () => {
    if (!nome.trim()) {
      definirErro('Informe o nome do paciente.');
      return;
    }
    aoSalvar({
      id: inicial?.id || crypto.randomUUID(),
      name: nome.trim(),
      birth: nascimento,
      cpf,
      phone: telefone,
      responsible: responsavel,
      address: endereco,
      plan: plano,
      paid: pago,
      used: inicial?.used || 0,
      total: inicial?.total || 10,
    });
  };

  return (
    <JanelaModal
      titulo={inicial ? 'Editar paciente' : 'Novo paciente'}
      aoFechar={aoFechar}
      acoes={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primary" onClick={enviarFormulario}>
            Salvar paciente
          </Botao>
        </>
      }
    >
      <div className="form-grid">
        <CampoFormulario rotulo="Nome completo" larguraTotal>
          <input value={nome} onChange={(e) => definirNome(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Data de nascimento">
          <input type="date" value={nascimento} onChange={(e) => definirNascimento(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="CPF">
          <input value={cpf} onChange={(e) => definirCpf(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Telefone">
          <input value={telefone} onChange={(e) => definirTelefone(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Responsável">
          <input value={responsavel} onChange={(e) => definirResponsavel(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Endereço" larguraTotal>
          <input value={endereco} onChange={(e) => definirEndereco(e.target.value)} />
        </CampoFormulario>
        <CampoFormulario rotulo="Modalidade">
          <select
            value={plano}
            onChange={(e) => definirPlano(e.target.value as 'Particular' | 'Convênio')}
          >
            <option value="Particular">Particular</option>
            <option value="Convênio">Convênio</option>
          </select>
        </CampoFormulario>
        <CampoFormulario rotulo="Situação do pacote">
          <select value={String(pago)} onChange={(e) => definirPago(e.target.value === 'true')}>
            <option value="false">Pendente</option>
            <option value="true">Pago</option>
          </select>
        </CampoFormulario>
      </div>
      <div className="error">{erro}</div>
    </JanelaModal>
  );
}

export function AreaProntuarios({
  patients: pacientes,
  evolutions: evolucoes,
  onOpenPatient: aoAbrirPaciente,
}: {
  patients: PacienteDemonstrativo[];
  evolutions: EvolucaoDemonstrativa[];
  onOpenPatient: () => void;
}) {
  return (
    <>
      <CabecalhoPagina
        sobretitulo="Registro clínico"
        titulo="Prontuários"
        subtitulo="Avaliações e evoluções reunidas em um só lugar."
      />
      <div className="notice">
        Demonstração com dados fictícios. Selecione um paciente na aba Pacientes para visualizar ou
        registrar avaliações e evoluções clínicas.
      </div>
      <Painel
        titulo="Prontuários dos pacientes"
        subtitulo={`${evolucoes.length} evolução(ões) registradas`}
      >
        <div className="simple-list">
          {pacientes.map((p) => (
            <div key={p.id} className="list-row">
              <div className="avatar">{obterIniciais(p.name)}</div>
              <div className="grow">
                <b>{p.name}</b>
                <p>
                  {evolucoes.filter((ev) => ev.pid === p.id).length} evolução(ões) · {p.plan}
                </p>
              </div>
              <Botao variante="link" onClick={aoAbrirPaciente}>
                Abrir ficha →
              </Botao>
            </div>
          ))}
        </div>
      </Painel>
    </>
  );
}

export function AreaFinanceira({
  ledger: lancamentos,
  patients: pacientes,
}: {
  ledger: LancamentoDemonstrativo[];
  patients: PacienteDemonstrativo[];
}) {
  const formatarReais = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const totais = useMemo(() => {
    const clinica = lancamentos
      .filter((x) => x.kind === 'Clínica / convênio')
      .reduce((acc, x) => acc + x.value, 0);
    const repasses = lancamentos
      .filter((x) => x.kind === 'Repasse da clínica' && x.status === 'Recebido')
      .reduce((acc, x) => acc + x.value, 0);
    const parte = lancamentos
      .filter((x) => x.kind.startsWith('Particular') && x.status === 'Recebido')
      .reduce((acc, x) => acc + x.value, 0);
    return {
      clinic: clinica,
      repasses,
      part: parte,
      cash: repasses + parte,
      balance: clinica - repasses,
    };
  }, [lancamentos]);

  return (
    <>
      <CabecalhoPagina
        sobretitulo="Gestão financeira"
        titulo="Financeiro"
        subtitulo="Acompanhe o caixa, os repasses da clínica e a situação dos pacotes."
      />
      <div className="notice">
        Visão restrita ao perfil Administradora (bloqueada para Parceira na interface e no servidor
        com <code>403 FORBIDDEN</code>).
      </div>
      <div className="stats">
        <CartaoIndicador
          rotulo="Entradas recebidas"
          valor={formatarReais(totais.cash)}
          legenda="particulares + repasses"
          icon="↗"
        />
        <CartaoIndicador
          rotulo="Produção da clínica"
          valor={formatarReais(totais.clinic)}
          legenda="valor esperado"
          icon="▤"
        />
        <CartaoIndicador
          rotulo="Repasses recebidos"
          valor={formatarReais(totais.repasses)}
          legenda="lançamentos parciais"
          icon="✓"
        />
        <CartaoIndicador
          rotulo="Saldo da clínica"
          valor={formatarReais(totais.balance)}
          legenda="produção menos repasses"
          icon="◷"
        />
      </div>

      <div className="section-grid">
        <Painel titulo="Lançamentos financeiros" subtitulo="Demonstrativo de caixa e repasses">
          <div className="simple-list">
            {lancamentos.map((lancamento) => (
              <div key={lancamento.id} className="list-row">
                <div className="grow">
                  <b>{lancamento.description}</b>
                  <p>
                    {formatarDataLegivel(lancamento.date)} · {lancamento.kind} ({lancamento.method})
                  </p>
                </div>
                <IndicadorStatus
                  rotulo={`${lancamento.status} · ${formatarReais(lancamento.value)}`}
                  tom={lancamento.status === 'Recebido' ? 'default' : 'amber'}
                />
              </div>
            ))}
          </div>
        </Painel>

        <Painel titulo="Pacotes dos pacientes" subtitulo="Controle de quitação">
          <div className="simple-list">
            {pacientes.map((p) => (
              <div key={p.id} className="list-row">
                <div className="grow">
                  <b>{p.name}</b>
                  <p>
                    {p.used}/{p.total} sessões · {p.plan}
                  </p>
                </div>
                <IndicadorStatus
                  rotulo={p.paid ? 'Pago' : 'Pendente'}
                  tom={p.paid ? 'default' : 'amber'}
                />
              </div>
            ))}
          </div>
        </Painel>
      </div>
    </>
  );
}

export function AreaRelatorios({ sessions: sessoes }: { sessions: SessaoApi[] }) {
  const contarStatus = (status: SessaoApi['status']) =>
    sessoes.filter((s) => s.status === status).length;

  return (
    <>
      <CabecalhoPagina
        sobretitulo="Acompanhe de perto"
        titulo="Relatórios"
        subtitulo="Indicadores de frequência e ritmo dos atendimentos."
        acao={<Botao onClick={() => window.print()}>↓ Imprimir / salvar PDF</Botao>}
      />
      <div className="stats">
        <CartaoIndicador
          rotulo="Realizados"
          valor={contarStatus('COMPLETED')}
          legenda="no período carregado"
          icon="✓"
        />
        <CartaoIndicador
          rotulo="Faltas"
          valor={contarStatus('MISSED')}
          legenda="no período carregado"
          icon="◷"
        />
        <CartaoIndicador
          rotulo="Desmarcados"
          valor={contarStatus('CANCELLED')}
          legenda="no período carregado"
          icon="×"
        />
        <CartaoIndicador
          rotulo="Confirmados"
          valor={contarStatus('CONFIRMED')}
          legenda="no período carregado"
          icon="▦"
        />
      </div>
      <Painel titulo="Resumo de status" subtitulo="Contagem consolidada da agenda">
        <div className="simple-list">
          {(['COMPLETED', 'MISSED', 'CANCELLED', 'CONFIRMED'] as const).map((status) => (
            <div key={status} className="list-row">
              <div className="grow">
                <b>{ROTULOS_STATUS[status]}</b>
              </div>
              <IndicadorStatus rotulo={String(contarStatus(status))} tom="blue" />
            </div>
          ))}
        </div>
      </Painel>
    </>
  );
}

export function SettingsWorkspace({
  userRole: perfilUsuario,
  apiOnline,
  onOpenAuth: aoAbrirAutenticacao,
  onReset: aoRestaurar,
}: {
  userRole: Perfil;
  apiOnline: boolean;
  onOpenAuth: () => void;
  onReset: () => void;
}) {
  return (
    <>
      <CabecalhoPagina
        sobretitulo="Seu espaço"
        titulo="Configurações"
        subtitulo="Gerencie o perfil de acesso e a conexão com a API."
      />
      <Painel
        titulo="Perfil e conexão"
        subtitulo="Alterne entre Administradora e Fisioterapeuta Parceira para validar permissões."
      >
        <div className="mini-panel">
          <p>
            Perfil ativo:{' '}
            <b>{perfilUsuario === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira'}</b> · Modo:{' '}
            <b>{apiOnline ? 'Conectado à API NestJS' : 'Demonstração local'}</b>
          </p>
          <div className="inline-actions">
            <Botao variante="primary" onClick={aoAbrirAutenticacao}>
              Trocar perfil / Autenticar na API
            </Botao>
            <Botao onClick={aoRestaurar}>Recarregar dados</Botao>
          </div>
        </div>
      </Painel>
    </>
  );
}
