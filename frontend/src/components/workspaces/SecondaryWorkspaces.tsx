import React, { useMemo, useState } from 'react';
import type { ApiSession, Role } from '../../types/agenda';
import {
  extractLocalCivilDate,
  formatHumanDate,
  formatTimeInterval,
  getInitials,
} from '../../lib/date-time';
import { STATUS_LABELS } from '../../lib/status';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { StatusPill } from '../ui/StatusPill';

export interface DemoPatient {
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

export interface DemoAssessment {
  date: string;
  prem: string;
  conv: string;
  complaint: string;
  history: string;
  goals: string;
  notes: string;
}

export interface DemoEvolution {
  id: string;
  pid: string;
  date: string;
  text: string;
  professional: string;
  eventId?: string | null;
}

export interface DemoLedgerEntry {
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

export const INITIAL_DEMO_PATIENTS: DemoPatient[] = [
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

export interface PatientsWorkspaceProps {
  patients: DemoPatient[];
  sessions: ApiSession[];
  assessments: Record<string, DemoAssessment>;
  evolutions: DemoEvolution[];
  userRole: Role;
  onSavePatient: (patient: DemoPatient) => void;
  onSaveAssessment: (patientId: string, assessment: DemoAssessment) => void;
  onSaveEvolution: (evolution: DemoEvolution) => void;
}

export function PatientsWorkspace({
  patients,
  sessions,
  assessments,
  evolutions,
  userRole,
  onSavePatient,
  onSaveAssessment,
  onSaveEvolution,
}: PatientsWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [tab, setTab] = useState<'visao' | 'historico' | 'avaliacao' | 'evolucoes'>('visao');
  const [editingPatient, setEditingPatient] = useState<DemoPatient | null>(null);
  const [patientModalOpen, setPatientModalOpen] = useState(false);

  const selectedPatient = patients.find((p) => p.id === selectedPatientId) || null;
  const filtered = patients.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));

  if (selectedPatient) {
    const patientSessions = sessions
      .filter((s) => s.patientId === selectedPatient.id)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const patientEvolutions = evolutions
      .filter((ev) => ev.pid === selectedPatient.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const assessment = assessments[selectedPatient.id];

    return (
      <>
        <Button
          variant="link"
          className="back"
          onClick={() => setSelectedPatientId(null)}
        >
          ← Voltar para pacientes
        </Button>

        <div className="panel">
          <div className="detail-hero">
            <div className="avatar">{getInitials(selectedPatient.name)}</div>
            <div className="grow">
              <div className="eyebrow">FICHA DO PACIENTE</div>
              <h2>{selectedPatient.name}</h2>
              <p>
                {selectedPatient.plan} · Responsável:{' '}
                {selectedPatient.responsible || 'não informado'}
              </p>
            </div>
            <div className="inline-actions">
              <Button
                onClick={() => {
                  setEditingPatient(selectedPatient);
                  setPatientModalOpen(true);
                }}
              >
                Editar cadastro
              </Button>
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
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tab ${tab === key ? 'active' : ''}`.trim()}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'visao' && (
          <div className="detail-wrap">
            <div className="panel detail-section">
              <h3>Dados do paciente</h3>
              <p className="section-caption">Informações de cadastro.</p>
              <div className="detail-row">
                <span>Nascimento</span>
                <b>{formatHumanDate(selectedPatient.birth)}</b>
              </div>
              <div className="detail-row">
                <span>CPF</span>
                <b>{selectedPatient.cpf || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Telefone</span>
                <b>{selectedPatient.phone || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Endereço</span>
                <b>{selectedPatient.address || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Responsável</span>
                <b>{selectedPatient.responsible || 'Não informado'}</b>
              </div>
            </div>

            <div className="panel detail-section">
              <h3>Pacote atual</h3>
              <p className="section-caption">Acompanhamento das sessões.</p>
              <div className="balance-box">
                Sessões utilizadas
                <strong>
                  {selectedPatient.used} <small>de {selectedPatient.total}</small>
                </strong>
                <div className="bar">
                  <i
                    style={{
                      width: `${Math.min(100, (selectedPatient.used / selectedPatient.total) * 100)}%`,
                    }}
                  />
                </div>
                <small>
                  {Math.max(0, selectedPatient.total - selectedPatient.used)} sessões restantes
                  {userRole === 'ADMIN'
                    ? selectedPatient.paid
                      ? ' · Pago'
                      : ' · Pagamento pendente'
                    : ''}
                </small>
              </div>
            </div>
          </div>
        )}

        {tab === 'historico' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <h3>Histórico de presença</h3>
            <p className="section-caption">
              Todas as sessões registradas na agenda, inclusive canceladas no histórico.
            </p>
            <div className="timeline">
              {patientSessions.length > 0 ? (
                patientSessions.map((s) => {
                  const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
                  return (
                    <div key={s.id} className="timeline-item">
                      <div className="timeline-date">
                        {formatHumanDate(localDate)}
                        <br />
                        {formatTimeInterval(s.startsAt, s.endsAt, s.timeZone)}
                      </div>
                      <div className="timeline-main">
                        <b>Atendimento agendado</b>
                        <p>Fuso: {s.timeZone}</p>
                        <StatusPill status={s.status} />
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

        {tab === 'avaliacao' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <h3>Avaliação inicial</h3>
            <p className="section-caption">Ficha estruturada com marcações rápidas.</p>
            {assessment ? (
              <div className="clinical-grid">
                <div className="clinical-card">
                  <h4>Triagem rápida</h4>
                  <div className="detail-row">
                    <span>Data</span>
                    <b>{formatHumanDate(assessment.date)}</b>
                  </div>
                  <div className="detail-row">
                    <span>Prematuridade</span>
                    <b>{assessment.prem}</b>
                  </div>
                  <div className="detail-row">
                    <span>Crise convulsiva</span>
                    <b>{assessment.conv}</b>
                  </div>
                </div>
                <div className="clinical-card">
                  <h4>Queixa e objetivos</h4>
                  <p>{assessment.complaint}</p>
                  <p>{assessment.goals}</p>
                </div>
              </div>
            ) : (
              <div className="empty">
                Nenhuma avaliação cadastrada.{' '}
                <Button
                  variant="link"
                  onClick={() =>
                    onSaveAssessment(selectedPatient.id, {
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
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === 'evolucoes' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <div className="section-title">
              <div>
                <h3>Evoluções clínicas</h3>
                <p className="section-caption">Registros em ordem cronológica.</p>
              </div>
              <Button
                variant="primary"
                onClick={() =>
                  onSaveEvolution({
                    id: Math.random().toString(36).slice(2, 10),
                    pid: selectedPatient.id,
                    date: new Date().toISOString().slice(0, 10),
                    text: 'Atividades de equilíbrio e mobilidade funcional com boa resposta.',
                    professional: 'Profissional Demo',
                  })
                }
              >
                ＋ Nova evolução rápida
              </Button>
            </div>
            {patientEvolutions.length > 0 ? (
              patientEvolutions.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div className="timeline-date">{formatHumanDate(ev.date)}</div>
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
      <PageHeader
        eyebrow="Cuidado contínuo"
        title="Pacientes"
        subtitle="Os detalhes de cada história, sempre por perto."
        action={
          <Button
            variant="primary"
            onClick={() => {
              setEditingPatient(null);
              setPatientModalOpen(true);
            }}
          >
            ＋ Novo paciente
          </Button>
        }
      />

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input
          className="search"
          placeholder="⌕  Buscar paciente pelo nome"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <Panel
        title="Pacientes em acompanhamento"
        subtitle={`${patients.length} paciente(s) na base`}
      >
        <div className="simple-list">
          {filtered.length > 0 ? (
            filtered.map((p) => (
              <div key={p.id} className="list-row">
                <div className="avatar">{getInitials(p.name)}</div>
                <div className="grow">
                  <b>{p.name}</b>
                  <p>
                    {p.responsible || 'Sem responsável informado'} · {p.plan}
                  </p>
                  <div className="progress" style={{ maxWidth: 200 }}>
                    <i style={{ width: `${Math.min(100, (p.used / p.total) * 100)}%` }} />
                  </div>
                </div>
                <StatusPill label={`${p.used}/${p.total} sessões`} tone="blue" />
                <Button variant="link" onClick={() => setSelectedPatientId(p.id)}>
                  Ver ficha →
                </Button>
              </div>
            ))
          ) : (
            <div className="empty">Nenhum paciente encontrado.</div>
          )}
        </div>
      </Panel>

      {patientModalOpen && (
        <PatientFormModal
          initial={editingPatient}
          onClose={() => setPatientModalOpen(false)}
          onSave={(p) => {
            onSavePatient(p);
            setPatientModalOpen(false);
          }}
        />
      )}
    </>
  );
}

function PatientFormModal({
  initial,
  onClose,
  onSave,
}: {
  initial: DemoPatient | null;
  onClose: () => void;
  onSave: (patient: DemoPatient) => void;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [birth, setBirth] = useState(initial?.birth || '');
  const [cpf, setCpf] = useState(initial?.cpf || '');
  const [phone, setPhone] = useState(initial?.phone || '');
  const [responsible, setResponsible] = useState(initial?.responsible || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [plan, setPlan] = useState<'Particular' | 'Convênio'>(initial?.plan || 'Particular');
  const [paid, setPaid] = useState(Boolean(initial?.paid));
  const [err, setErr] = useState('');

  const handleSubmit = () => {
    if (!name.trim()) {
      setErr('Informe o nome do paciente.');
      return;
    }
    onSave({
      id: initial?.id || crypto.randomUUID(),
      name: name.trim(),
      birth,
      cpf,
      phone,
      responsible,
      address,
      plan,
      paid,
      used: initial?.used || 0,
      total: initial?.total || 10,
    });
  };

  return (
    <ModalDialog
      title={initial ? 'Editar paciente' : 'Novo paciente'}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={handleSubmit}>
            Salvar paciente
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <FormField label="Nome completo" fullWidth>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Data de nascimento">
          <input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} />
        </FormField>
        <FormField label="CPF">
          <input value={cpf} onChange={(e) => setCpf(e.target.value)} />
        </FormField>
        <FormField label="Telefone">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </FormField>
        <FormField label="Responsável">
          <input value={responsible} onChange={(e) => setResponsible(e.target.value)} />
        </FormField>
        <FormField label="Endereço" fullWidth>
          <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </FormField>
        <FormField label="Modalidade">
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as 'Particular' | 'Convênio')}
          >
            <option value="Particular">Particular</option>
            <option value="Convênio">Convênio</option>
          </select>
        </FormField>
        <FormField label="Situação do pacote">
          <select value={String(paid)} onChange={(e) => setPaid(e.target.value === 'true')}>
            <option value="false">Pendente</option>
            <option value="true">Pago</option>
          </select>
        </FormField>
      </div>
      <div className="error">{err}</div>
    </ModalDialog>
  );
}

export function ChartsWorkspace({
  patients,
  evolutions,
  onOpenPatient,
}: {
  patients: DemoPatient[];
  evolutions: DemoEvolution[];
  onOpenPatient: () => void;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Registro clínico"
        title="Prontuários"
        subtitle="Avaliações e evoluções reunidas em um só lugar."
      />
      <div className="notice">
        Demonstração com dados fictícios. Selecione um paciente na aba Pacientes para visualizar ou
        registrar avaliações e evoluções clínicas.
      </div>
      <Panel
        title="Prontuários dos pacientes"
        subtitle={`${evolutions.length} evolução(ões) registradas`}
      >
        <div className="simple-list">
          {patients.map((p) => (
            <div key={p.id} className="list-row">
              <div className="avatar">{getInitials(p.name)}</div>
              <div className="grow">
                <b>{p.name}</b>
                <p>
                  {evolutions.filter((ev) => ev.pid === p.id).length} evolução(ões) · {p.plan}
                </p>
              </div>
              <Button variant="link" onClick={onOpenPatient}>
                Abrir ficha →
              </Button>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}

export function FinanceWorkspace({
  ledger,
  patients,
}: {
  ledger: DemoLedgerEntry[];
  patients: DemoPatient[];
}) {
  const formatBrl = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const totals = useMemo(() => {
    const clinic = ledger
      .filter((x) => x.kind === 'Clínica / convênio')
      .reduce((acc, x) => acc + x.value, 0);
    const repasses = ledger
      .filter((x) => x.kind === 'Repasse da clínica' && x.status === 'Recebido')
      .reduce((acc, x) => acc + x.value, 0);
    const part = ledger
      .filter((x) => x.kind.startsWith('Particular') && x.status === 'Recebido')
      .reduce((acc, x) => acc + x.value, 0);
    return {
      clinic,
      repasses,
      part,
      cash: repasses + part,
      balance: clinic - repasses,
    };
  }, [ledger]);

  return (
    <>
      <PageHeader
        eyebrow="Gestão financeira"
        title="Financeiro"
        subtitle="Acompanhe o caixa, os repasses da clínica e a situação dos pacotes."
      />
      <div className="notice">
        Visão restrita ao perfil Administradora (bloqueada para Parceira na interface e no servidor
        com <code>403 FORBIDDEN</code>).
      </div>
      <div className="stats">
        <StatCard
          label="Entradas recebidas"
          value={formatBrl(totals.cash)}
          caption="particulares + repasses"
          icon="↗"
        />
        <StatCard
          label="Produção da clínica"
          value={formatBrl(totals.clinic)}
          caption="valor esperado"
          icon="▤"
        />
        <StatCard
          label="Repasses recebidos"
          value={formatBrl(totals.repasses)}
          caption="lançamentos parciais"
          icon="✓"
        />
        <StatCard
          label="Saldo da clínica"
          value={formatBrl(totals.balance)}
          caption="produção menos repasses"
          icon="◷"
        />
      </div>

      <div className="section-grid">
        <Panel title="Lançamentos financeiros" subtitle="Demonstrativo de caixa e repasses">
          <div className="simple-list">
            {ledger.map((entry) => (
              <div key={entry.id} className="list-row">
                <div className="grow">
                  <b>{entry.description}</b>
                  <p>
                    {formatHumanDate(entry.date)} · {entry.kind} ({entry.method})
                  </p>
                </div>
                <StatusPill
                  label={`${entry.status} · ${formatBrl(entry.value)}`}
                  tone={entry.status === 'Recebido' ? 'default' : 'amber'}
                />
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Pacotes dos pacientes" subtitle="Controle de quitação">
          <div className="simple-list">
            {patients.map((p) => (
              <div key={p.id} className="list-row">
                <div className="grow">
                  <b>{p.name}</b>
                  <p>
                    {p.used}/{p.total} sessões · {p.plan}
                  </p>
                </div>
                <StatusPill
                  label={p.paid ? 'Pago' : 'Pendente'}
                  tone={p.paid ? 'default' : 'amber'}
                />
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

export function ReportsWorkspace({ sessions }: { sessions: ApiSession[] }) {
  const countStatus = (status: ApiSession['status']) =>
    sessions.filter((s) => s.status === status).length;

  return (
    <>
      <PageHeader
        eyebrow="Acompanhe de perto"
        title="Relatórios"
        subtitle="Indicadores de frequência e ritmo dos atendimentos."
        action={<Button onClick={() => window.print()}>↓ Imprimir / salvar PDF</Button>}
      />
      <div className="stats">
        <StatCard
          label="Realizados"
          value={countStatus('COMPLETED')}
          caption="no período carregado"
          icon="✓"
        />
        <StatCard
          label="Faltas"
          value={countStatus('MISSED')}
          caption="no período carregado"
          icon="◷"
        />
        <StatCard
          label="Desmarcados"
          value={countStatus('CANCELLED')}
          caption="no período carregado"
          icon="×"
        />
        <StatCard
          label="Confirmados"
          value={countStatus('CONFIRMED')}
          caption="no período carregado"
          icon="▦"
        />
      </div>
      <Panel title="Resumo de status" subtitle="Contagem consolidada da agenda">
        <div className="simple-list">
          {(['COMPLETED', 'MISSED', 'CANCELLED', 'CONFIRMED'] as const).map((status) => (
            <div key={status} className="list-row">
              <div className="grow">
                <b>{STATUS_LABELS[status]}</b>
              </div>
              <StatusPill label={String(countStatus(status))} tone="blue" />
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}

export function SettingsWorkspace({
  userRole,
  apiOnline,
  onOpenAuth,
  onReset,
}: {
  userRole: Role;
  apiOnline: boolean;
  onOpenAuth: () => void;
  onReset: () => void;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Seu espaço"
        title="Configurações"
        subtitle="Gerencie o perfil de acesso e a conexão com a API."
      />
      <Panel
        title="Perfil e conexão"
        subtitle="Alterne entre Administradora e Fisioterapeuta Parceira para validar permissões."
      >
        <div className="mini-panel">
          <p>
            Perfil ativo:{' '}
            <b>{userRole === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira'}</b> · Modo:{' '}
            <b>{apiOnline ? 'Conectado à API NestJS' : 'Demonstração local'}</b>
          </p>
          <div className="inline-actions">
            <Button variant="primary" onClick={onOpenAuth}>
              Trocar perfil / Autenticar na API
            </Button>
            <Button onClick={onReset}>Recarregar dados</Button>
          </div>
        </div>
      </Panel>
    </>
  );
}
