import { useMemo } from 'react';
import type { DemoPatient, DemoEntry } from '../../types/demo';
import { formatHumanDate } from '../../lib/date-time';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { StatusPill } from '../ui/StatusPill';

export function FinanceWorkspace({
  ledger: entries,
  patients: patients,
}: {
  ledger: DemoEntry[];
  patients: DemoPatient[];
}) {
  const formatBrl = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const totals = useMemo(() => {
    const clinic = entries
      .filter((x) => x.kind === 'Clínica / convênio')
      .reduce((acc, x) => acc + x.value, 0);
    const transfers = entries
      .filter((x) => x.kind === 'Repasse da clínica' && x.status === 'Recebido')
      .reduce((acc, x) => acc + x.value, 0);
    const part = entries
      .filter((x) => x.kind.startsWith('Particular') && x.status === 'Recebido')
      .reduce((acc, x) => acc + x.value, 0);
    return {
      clinic: clinic,
      transfers,
      part: part,
      cash: transfers + part,
      balance: clinic - transfers,
    };
  }, [entries]);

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
          legend="particulares + repasses"
          icon="↗"
        />
        <StatCard
          label="Produção da clínica"
          value={formatBrl(totals.clinic)}
          legend="valor esperado"
          icon="▤"
        />
        <StatCard
          label="Repasses recebidos"
          value={formatBrl(totals.transfers)}
          legend="lançamentos parciais"
          icon="✓"
        />
        <StatCard
          label="Saldo da clínica"
          value={formatBrl(totals.balance)}
          legend="produção menos repasses"
          icon="◷"
        />
      </div>

      <div className="section-grid">
        <Panel title="Lançamentos financeiros" subtitle="Demonstrativo de caixa e repasses">
          <div className="simple-list">
            {entries.map((entry) => (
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
