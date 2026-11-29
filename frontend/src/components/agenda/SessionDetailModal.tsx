import React, { useEffect, useState } from 'react';
import type {
  SessaoApi,
  AlteracaoStatusSessaoApi,
  Perfil,
  EscopoEdicaoSerie,
  StatusSessao,
} from '../../types/agenda';
import {
  extrairDataCivilLocal,
  extrairHorarioLocal,
  formatarDataLegivel,
  formatarIntervaloHorario,
  obterDuracaoMinutos,
} from '../../lib/date-time';
import { ROTULOS_STATUS } from '../../lib/status';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';
import { JanelaModal } from '../ui/ModalDialog';
import { IndicadorStatus } from '../ui/StatusPill';
import { SeletorRapidoStatus } from './StatusQuickSelector';

export interface PropriedadesModalDetalhesSessao {
  sessao: SessaoApi;
  nomePaciente: string;
  nomeProfissional: string;
  nomeResponsavelStatus?: string | null;
  idUsuarioAtual: string;
  perfilUsuarioAtual: Perfil;
  podeModificar: boolean;
  resumoPacote?: string;
  aoCarregarHistoricoStatus?: (idSessao: string) => Promise<AlteracaoStatusSessaoApi[]>;
  aoFechar: () => void;
  aoEditarHorario: (sessao: SessaoApi) => void;
  aoAtualizarStatus: (
    idSessao: string,
    proximoStatus: StatusSessao,
    escopo?: EscopoEdicaoSerie,
    correcao?: boolean,
  ) => Promise<void>;
  aoCancelarSessao: (idSessao: string, escopo?: EscopoEdicaoSerie) => Promise<void>;
}

export function ModalDetalhesSessao({
  sessao: sessao,
  nomePaciente: nomePaciente,
  nomeProfissional: nomeProfissional,
  nomeResponsavelStatus: nomeResponsavelStatus,
  perfilUsuarioAtual: perfilUsuarioAtual,
  podeModificar: podeModificar,
  resumoPacote: resumoPacote,
  aoCarregarHistoricoStatus: aoCarregarHistoricoStatus,
  aoFechar: aoFechar,
  aoEditarHorario: aoEditarHorario,
  aoAtualizarStatus: aoAtualizarStatus,
  aoCancelarSessao: aoCancelarSessao,
}: PropriedadesModalDetalhesSessao) {
  const [status, definirStatus] = useState<StatusSessao>(sessao.status);
  const [escopoCancelamento, definirEscopoCancelamento] = useState<EscopoEdicaoSerie>('SINGLE');
  const [modoCorrecao, definirModoCorrecao] = useState(false);
  const [enviando, definirEnviando] = useState(false);
  const [mensagemErro, definirMensagemErro] = useState('');
  const [historico, definirHistorico] = useState<AlteracaoStatusSessaoApi[]>([]);

  const pertenceASerie = Boolean(sessao.seriesId);
  const statusFinalBloqueado = sessao.status !== 'CONFIRMED';
  const podeEditarStatus = podeModificar && (!statusFinalBloqueado || modoCorrecao);
  const dataCivil = extrairDataCivilLocal(sessao.startsAt, sessao.timeZone);
  const rotuloIntervalo = formatarIntervaloHorario(sessao.startsAt, sessao.endsAt, sessao.timeZone);
  const duracaoMinutos = obterDuracaoMinutos(sessao.startsAt, sessao.endsAt);

  useEffect(() => {
    let active = true;
    if (aoCarregarHistoricoStatus) {
      aoCarregarHistoricoStatus(sessao.id)
        .then((itens) => {
          if (active) definirHistorico(itens);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [sessao.id, aoCarregarHistoricoStatus]);

  const salvarStatus = async () => {
    definirMensagemErro('');
    definirEnviando(true);
    try {
      const escopoEfetivo =
        !modoCorrecao && status === 'CANCELLED' && pertenceASerie ? escopoCancelamento : 'SINGLE';
      await aoAtualizarStatus(sessao.id, status, escopoEfetivo, modoCorrecao);
    } catch (erro) {
      definirMensagemErro(erro instanceof Error ? erro.message : 'Falha ao atualizar status.');
    } finally {
      definirEnviando(false);
    }
  };

  const tratarCancelamento = async () => {
    definirMensagemErro('');
    definirEnviando(true);
    try {
      await aoCancelarSessao(sessao.id, pertenceASerie ? escopoCancelamento : 'SINGLE');
    } catch (erro) {
      definirMensagemErro(erro instanceof Error ? erro.message : 'Falha ao cancelar sessão.');
    } finally {
      definirEnviando(false);
    }
  };

  return (
    <JanelaModal
      titulo="Detalhes do atendimento"
      aoFechar={aoFechar}
      acoes={
        podeModificar && !statusFinalBloqueado ? (
          <>
            <Botao variante="danger" onClick={tratarCancelamento} disabled={enviando}>
              {pertenceASerie && escopoCancelamento !== 'SINGLE'
                ? 'Cancelar série (liberar vagas)'
                : 'Cancelar sessão (liberar vaga)'}
            </Botao>
            <Botao onClick={() => aoEditarHorario(sessao)} disabled={enviando}>
              Remarcar horário
            </Botao>
            <Botao variante="primary" onClick={salvarStatus} disabled={enviando}>
              {enviando ? 'Salvando...' : 'Salvar status'}
            </Botao>
          </>
        ) : modoCorrecao && perfilUsuarioAtual === 'ADMIN' ? (
          <>
            <Botao onClick={() => definirModoCorrecao(false)} disabled={enviando}>
              Cancelar correção
            </Botao>
            <Botao variante="primary" onClick={salvarStatus} disabled={enviando}>
              {enviando ? 'Corrigindo...' : 'Aplicar correção'}
            </Botao>
          </>
        ) : (
          <>
            {statusFinalBloqueado && perfilUsuarioAtual === 'ADMIN' && (
              <Botao onClick={() => definirModoCorrecao(true)}>
                Corrigir status e saldo
              </Botao>
            )}
            <Botao onClick={aoFechar}>Fechar</Botao>
          </>
        )
      }
    >
      <div className="notice">
        <div className="notice-header-row">
          <div>
            <b>{nomePaciente}</b>
            {pertenceASerie ? <span className="series-badge">↻ Série semanal</span> : null}
          </div>
          <IndicadorStatus status={sessao.status} />
        </div>
        {formatarDataLegivel(dataCivil)} · {rotuloIntervalo} ({duracaoMinutos} min) · {nomeProfissional}
        {resumoPacote ? (
          <>
            <br />
            {resumoPacote}
          </>
        ) : null}
        {sessao.statusUpdatedAt && (
          <div className="status-audit-note">
            Última atualização de status:{' '}
            <b>{nomeResponsavelStatus || nomeProfissional}</b> em{' '}
            {formatarDataLegivel(extrairDataCivilLocal(sessao.statusUpdatedAt, sessao.timeZone))} às{' '}
            {extrairHorarioLocal(sessao.statusUpdatedAt, sessao.timeZone)}
          </div>
        )}
      </div>

      {statusFinalBloqueado && !modoCorrecao ? (
        <div className="form-note" style={{ marginBottom: 14 }}>
          Este atendimento já foi registrado como <b>{ROTULOS_STATUS[sessao.status]}</b>. Não é mais
          possível alterar seu status, remarcar ou cancelar a sessão
          {perfilUsuarioAtual === 'ADMIN'
            ? ' (use "Corrigir status e saldo" caso seja necessário um ajuste administrativo).'
            : '.'}
        </div>
      ) : podeEditarStatus ? (
        <>
          <CampoFormulario
            rotulo={
              modoCorrecao
                ? 'Correção administrativa de status (ajusta o saldo do pacote)'
                : 'Marcar presença / status da sessão'
            }
          >
            <SeletorRapidoStatus
              valor={status}
              aoAlterar={definirStatus}
              desabilitado={enviando}
            />
          </CampoFormulario>

          {!modoCorrecao && pertenceASerie && perfilUsuarioAtual === 'ADMIN' && (
            <CampoFormulario rotulo="Alcance do cancelamento na série" htmlFor="session-cancel-scope">
              <select
                id="session-cancel-scope"
                value={escopoCancelamento}
                onChange={(e) => definirEscopoCancelamento(e.target.value as EscopoEdicaoSerie)}
              >
                <option value="SINGLE">Apenas esta ocorrência</option>
                <option value="THIS_AND_FUTURE">
                  Esta e as próximas ocorrências (preserva histórico)
                </option>
                <option value="ALL">Toda a série pendente (preserva realizadas/faltas)</option>
              </select>
            </CampoFormulario>
          )}
        </>
      ) : (
        <div className="form-note">
          Somente a profissional responsável pelo atendimento ou a administradora podem alterar o
          status desta sessão.
        </div>
      )}

      {historico.length > 0 && (
        <div className="status-history-box">
          <b>Registro de alterações de status</b>
          <div className="status-history-list">
            {historico.map((item) => {
              const alterarData = formatarDataLegivel(
                extrairDataCivilLocal(item.changedAt, sessao.timeZone),
              );
              const alterarHorario = extrairHorarioLocal(item.changedAt, sessao.timeZone);
              return (
                <div key={item.id} className="status-history-row">
                  <span>
                    {item.previousStatus
                      ? `${ROTULOS_STATUS[item.previousStatus]} → ${ROTULOS_STATUS[item.newStatus]}`
                      : `Criado como ${ROTULOS_STATUS[item.newStatus]}`}
                  </span>
                  <small>
                    {item.changedBy.name} · {alterarData} {alterarHorario}
                  </small>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="form-note">
        Cancelar altera o status para <b>Desmarcado</b> (<code>CANCELLED</code>), liberando o
        intervalo <code>{rotuloIntervalo}</code> para outro atendimento sem apagar o histórico.
      </div>

      <div className="error" role="alert">
        {mensagemErro}
      </div>
    </JanelaModal>
  );
}
