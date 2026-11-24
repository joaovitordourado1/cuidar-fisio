import type { SessaoApi } from '../../types/agenda';
import { ROTULOS_STATUS } from '../../lib/status';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { CartaoIndicador } from '../ui/StatCard';
import { IndicadorStatus } from '../ui/StatusPill';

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
