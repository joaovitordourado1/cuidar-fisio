import { useMemo } from 'react';
import type { PacienteDemonstrativo, LancamentoDemonstrativo } from '../../types/demonstracao';
import { formatarDataLegivel } from '../../lib/date-time';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { CartaoIndicador } from '../ui/StatCard';
import { IndicadorStatus } from '../ui/StatusPill';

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
