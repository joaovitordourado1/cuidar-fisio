'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  DadosFormularioSessao,
  SessaoApi,
  ProfissionalAutenticado,
  ItemCatalogoPaciente,
  ItemCatalogoProfissional,
  ModalidadeCoberturaPacote,
  PacoteApi,
  Perfil,
  EscopoEdicaoSerie,
  StatusSessao,
} from '../types/agenda';
import { salvarAgendamentoNaApi } from '../lib/salvar-agendamento';
import { salvarAgendamentoLocal, alterarStatusLocal } from '../demonstracao/agenda-local';
import { apiAgenda, apiClinica } from '../lib/api';
import {
  FUSO_HORARIO_PADRAO,
  extrairDataCivilLocal,
  gerarIdLocal,
  obterSegundaFeira,
  paraDataIso,
} from '../lib/date-time';
import { EstruturaAplicacao, SecaoNavegacao } from './layout/AppShell';
import { VisaoAgenda } from './agenda/AgendaView';
import { ModalAutenticacao } from './access/AuthModal';
import { AreaPacientes } from './workspaces/AreaPacientes';
import type { PacienteClinico } from '../types/clinica';
import { AreaProntuarios } from './workspaces/AreaProntuarios';
import { AreaFinanceira } from './workspaces/AreaFinanceira';
import { AreaRelatorios } from './workspaces/AreaRelatorios';
import { AreaConfiguracoes } from './workspaces/AreaConfiguracoes';
import type { PacienteDemonstrativo, AvaliacaoDemonstrativa, EvolucaoDemonstrativa } from '../types/demonstracao';
import {
  ADMIN_DEMONSTRATIVA,
  PARCEIRA_DEMONSTRATIVA,
  PROFISSIONAIS_INICIAIS,
  SESSOES_INICIAIS,
  PACOTES_INICIAIS,
  LANCAMENTOS_INICIAIS,
  PACIENTES_DEMONSTRATIVOS_INICIAIS,
} from '../demonstracao/dados';

function pacienteDaApi(p: PacienteClinico): PacienteDemonstrativo {
  return { id: p.id, name: p.name, birth: p.birthDate ?? '', cpf: p.cpf ?? '',
    phone: p.phone ?? '', responsible: p.guardian ?? '', address: p.address ?? '',
    plan: 'Particular', used: 0, total: 0, paid: false };
}

export function CuidarApp() {
  const [fichaInicial, definirFichaInicial] = useState<string | null>(null);
  const [secaoAtiva, definirSecaoAtiva] = useState<SecaoNavegacao>('Agenda');
  const [menuLateralAberto, definirMenuLateralAberto] = useState(false);
  const [modalAutenticacaoAberto, definirModalAutenticacaoAberto] = useState(false);
  const [mensagemAviso, definirMensagemAviso] = useState<string | null>(null);

  const [token, definirToken] = useState<string | null>(null);
  const [apiOnline, definirApiOnline] = useState(false);
  const [carregandoAgenda, definirCarregandoAgenda] = useState(false);
  const [usuarioAtual, definirUsuarioAtual] = useState<ProfissionalAutenticado>(ADMIN_DEMONSTRATIVA);

  const [dataSelecionada, definirDataSelecionada] = useState<string>(() => {
    const agora = new Date();
    const destino = agora.getDay() === 0 || agora.getDay() === 6 ? obterSegundaFeira(agora) : agora;
    return paraDataIso(destino);
  });
  const [filtroProfissional, definirFiltroProfissional] = useState<string>('');

  const [sessoes, definirSessoes] = useState<SessaoApi[]>(SESSOES_INICIAIS);
  const [pacotes, definirPacotes] = useState<PacoteApi[]>(PACOTES_INICIAIS);
  const [pacientes, definirPacientes] = useState<PacienteDemonstrativo[]>(PACIENTES_DEMONSTRATIVOS_INICIAIS);
  const [pacientesDaApi, definirPacientesDaApi] = useState<ItemCatalogoPaciente[]>([]);
  const [profissionais, definirProfissionais] =
    useState<ItemCatalogoProfissional[]>(PROFISSIONAIS_INICIAIS);
  const [avaliacoes, definirAvaliacoes] = useState<Record<string, AvaliacaoDemonstrativa>>({});
  const [evolucoes, definirEvolucoes] = useState<EvolucaoDemonstrativa[]>([]);

  const mostrarAviso = useCallback((mensagem: string) => {
    definirMensagemAviso(mensagem);
  }, []);

  useEffect(() => {
    if (!mensagemAviso) return;
    const temporizador = window.setTimeout(() => definirMensagemAviso(null), 3200);
    return () => window.clearTimeout(temporizador);
  }, [mensagemAviso]);

  const buscarSemanaNaApi = useCallback(
    async (tokenAtivo: string, dataSemana: string, filtroProfissional: string) => {
      definirCarregandoAgenda(true);
      try {
        const resposta = await apiAgenda.listarSessoesPorSemana(
          tokenAtivo,
          dataSemana,
          FUSO_HORARIO_PADRAO,
          filtroProfissional || undefined,
        );
        definirSessoes(resposta.items);
      } finally {
        definirCarregandoAgenda(false);
      }
    },
    [],
  );

  const autenticarNaApi = useCallback(
    async (email: string, senha: string) => {
      const respostaLogin = await apiAgenda.entrar(email, senha);
      if (
        respostaLogin.professional.role === 'PARTNER' &&
        secaoAtiva === 'Financeiro'
      ) {
        definirSecaoAtiva('Agenda');
      }

      const [respostaPacientes, respostaProfissionais, respostaPacotes] = await Promise.all([
        apiAgenda.listarPacientes(respostaLogin.accessToken),
        apiAgenda.listarProfissionais(respostaLogin.accessToken),
        apiAgenda.listarPacotes(respostaLogin.accessToken).catch(() => ({ items: [] })),
      ]);
      definirPacientesDaApi(respostaPacientes.items);
      definirPacotes(respostaPacotes.items);
      definirToken(respostaLogin.accessToken);
      definirUsuarioAtual(respostaLogin.professional);
      definirApiOnline(true);

      definirPacientes(respostaPacientes.items.map((p) => pacienteDaApi({
        ...p, birthDate: null, cpf: null, phone: null, address: null, guardian: null,
      })));
      definirFichaInicial(null);
      definirSessoes([]);
      definirProfissionais(respostaProfissionais.items);

      const filtroUtilizado = respostaLogin.professional.role === 'PARTNER' ? '' : filtroProfissional;
      await buscarSemanaNaApi(respostaLogin.accessToken, dataSelecionada, filtroUtilizado);
      mostrarAviso(`Conectada como ${respostaLogin.professional.name}.`);
    },
    [secaoAtiva, buscarSemanaNaApi, filtroProfissional, dataSelecionada, mostrarAviso],
  );

  const alterarDataSelecionada = async (proximaData: string) => {
    definirDataSelecionada(proximaData);
    if (token && apiOnline) {
      await buscarSemanaNaApi(
        token,
        proximaData,
        usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
      ).catch(() => {
        mostrarAviso('Não foi possível consultar a semana na API.');
      });
    }
  };

  const alterarFiltroProfissional = async (idProfissional: string) => {
    definirFiltroProfissional(idProfissional);
    if (token && apiOnline) {
      await buscarSemanaNaApi(token, dataSelecionada, idProfissional).catch(() => {
        mostrarAviso('Falha ao filtrar agenda por profissional.');
      });
    }
  };

  const estadoAgendaLocal = { sessoes, usuarioAtual, definirSessoes, definirDataSelecionada, mostrarAviso };

  const criarOuReagendar = async (dados: DadosFormularioSessao) => {
    if (!token || !apiOnline) return salvarAgendamentoLocal(dados, estadoAgendaLocal);

    const { sessao, mensagem } = await salvarAgendamentoNaApi(token, dados);
    const data = extrairDataCivilLocal(sessao.startsAt, sessao.timeZone);
    definirDataSelecionada(data);
    await buscarSemanaNaApi(token, data, usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional);
    mostrarAviso(mensagem);
  };

  const atualizarStatus = async (
    idSessao: string,
    proximoStatus: StatusSessao,
    escopo: EscopoEdicaoSerie = 'SINGLE',
    correcao = false,
  ) => {
    if (token && apiOnline) {
      const resposta = await apiAgenda.atualizarStatusSessao(
        token,
        idSessao,
        proximoStatus,
        escopo,
        correcao,
      );
      await Promise.all([
        buscarSemanaNaApi(
          token,
          dataSelecionada,
          usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
        ),
        apiAgenda
          .listarPacotes(token)
          .then((res) => definirPacotes(res.items))
          .catch(() => undefined),
      ]);
      const quantidade = resposta.updatedItems?.length || 1;
      mostrarAviso(
        correcao
          ? 'Status corrigido e saldo do pacote atualizado.'
          : quantidade > 1
            ? `${quantidade} ocorrências da série atualizadas.`
            : 'Status atualizado.',
      );
      return;
    }

    alterarStatusLocal(idSessao, proximoStatus, escopo, estadoAgendaLocal, correcao);
  };

  const cancelarSessao = async (
    idSessao: string,
    escopo: EscopoEdicaoSerie = 'SINGLE',
  ) => {
    await atualizarStatus(idSessao, 'CANCELLED', escopo);
  };

  const alternarPerfilDemonstrativo = (perfil: Perfil) => {
    const proximoUsuario = perfil === 'ADMIN' ? ADMIN_DEMONSTRATIVA : PARCEIRA_DEMONSTRATIVA;
    definirUsuarioAtual(proximoUsuario);
    if (perfil === 'PARTNER') {
      definirFiltroProfissional('');
      if (secaoAtiva === 'Financeiro') {
        definirSecaoAtiva('Agenda');
      }
    }
    mostrarAviso(`Perfil alterado para ${proximoUsuario.name}.`);
  };

  const catalogoPacientes: ItemCatalogoPaciente[] = pacientes.map((p) => ({
    id: p.id,
    name: p.name,
  }));

  return (
    <>
      <EstruturaAplicacao
        secaoAtiva={secaoAtiva}
        aoSelecionarSecao={(secao) => { definirFichaInicial(null); definirSecaoAtiva(secao); }}
        nomeUsuario={usuarioAtual.name}
        perfilUsuario={usuarioAtual.role}
        rotuloConexao={apiOnline ? 'CONECTADO À API' : 'MODO DEMONSTRAÇÃO'}
        menuLateralAberto={menuLateralAberto}
        aoAlternarMenuLateral={() => definirMenuLateralAberto((aberto) => !aberto)}
        aoFecharMenuLateral={() => definirMenuLateralAberto(false)}
        aoAbrirModalAutenticacao={() => definirModalAutenticacaoAberto(true)}
        aoRestaurarDemonstracao={async () => {
          if (token && apiOnline) {
            await buscarSemanaNaApi(
              token,
              dataSelecionada,
              usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
            );
            mostrarAviso('Agenda sincronizada com a API.');
          } else {
            definirSessoes(SESSOES_INICIAIS);
            definirPacientes(PACIENTES_DEMONSTRATIVOS_INICIAIS);
            mostrarAviso('Dados de demonstração restaurados.');
          }
        }}
      >
        {secaoAtiva === 'Agenda' && (
          <VisaoAgenda
            key={apiOnline ? usuarioAtual.id : 'demonstracao'}
            sessoes={sessoes}
            pacientes={apiOnline ? pacientesDaApi : catalogoPacientes}
            profissionais={apiOnline ? profissionais : PROFISSIONAIS_INICIAIS}
            pacotes={pacotes}
            idUsuarioAtual={usuarioAtual.id}
            perfilUsuarioAtual={usuarioAtual.role}
            dataSelecionada={dataSelecionada}
            filtroProfissional={filtroProfissional}
            carregando={carregandoAgenda}
            aoAlterarData={alterarDataSelecionada}
            aoAlterarFiltroProfissional={alterarFiltroProfissional}
            aoCriarOuReagendar={criarOuReagendar}
            aoAtualizarStatus={atualizarStatus}
            aoCancelarSessao={cancelarSessao}
            aoCarregarHistoricoStatus={async (idSessao) => {
              if (token && apiOnline) {
                const resposta = await apiAgenda.listarHistoricoStatusSessao(token, idSessao);
                return resposta.items;
              }
              return [];
            }}
          />
        )}

        {secaoAtiva === 'Pacientes' && (
          <AreaPacientes
            key={token ?? 'demonstracao'}
            tokenClinico={apiOnline ? token : null}
            fichaInicial={fichaInicial}
            pacientes={pacientes}
            sessoes={sessoes}
            pacotes={pacotes}
            avaliacoes={avaliacoes}
            evolucoes={evolucoes}
            perfilUsuario={usuarioAtual.role}
            aoSalvarPaciente={async (paciente, idExistente) => {
              const salvo = token && apiOnline ? pacienteDaApi(await apiClinica.salvarPaciente(token, {
                name: paciente.name, birthDate: paciente.birth, cpf: paciente.cpf, phone: paciente.phone,
                address: paciente.address, guardian: paciente.responsible.trim() || null,
              }, idExistente)) : paciente;
              definirPacientes((anterior) => anterior.some((p) => p.id === salvo.id)
                ? anterior.map((p) => (p.id === salvo.id ? salvo : p))
                : [...anterior, salvo]);
              if (apiOnline) {
                definirPacientesDaApi((anterior) => [
                  ...anterior.filter((p) => p.id !== salvo.id), { id: salvo.id, name: salvo.name },
                ]);
              }
              mostrarAviso(apiOnline ? 'Paciente salvo na API.' : 'Paciente salvo no modo demonstração.');
            }}
            aoCriarPacote={async (dadosPacote) => {
              if (token && apiOnline) {
                const novo = await apiAgenda.criarPacote(token, dadosPacote);
                definirPacotes((anterior) => [novo, ...anterior]);
                mostrarAviso('Pacote de sessões criado.');
                return;
              }
              const novoLocal: PacoteApi = {
                id: gerarIdLocal(),
                patientId: dadosPacote.patientId,
                coverageType: dadosPacote.coverageType,
                totalSessions: dadosPacote.totalSessions,
                usedSessions: 0,
                remainingSessions: dadosPacote.totalSessions,
                completedSessionsCount: 0,
                healthPlanBillableAbsencesCount: 0,
                consumptions: [],
              };
              definirPacotes((anterior) => [novoLocal, ...anterior]);
              mostrarAviso('Pacote criado em modo demonstração.');
            }}
            aoCarregarHistoricoPresenca={async (idPaciente, pagina, aPartirDeData) => {
              if (token && apiOnline) {
                return apiAgenda.listarHistoricoPresencaPaciente(
                  token,
                  idPaciente,
                  pagina,
                  10,
                  aPartirDeData,
                );
              }
              return null;
            }}
            aoSalvarAvaliacao={(idPaciente, avaliacao) => {
              definirAvaliacoes((anterior) => ({ ...anterior, [idPaciente]: avaliacao }));
              mostrarAviso('Avaliação registrada.');
            }}
            aoSalvarEvolucao={(evolucao) => {
              definirEvolucoes((anterior) => [...anterior, evolucao]);
              mostrarAviso('Evolução registrada.');
            }}
          />
        )}

        {secaoAtiva === 'Prontuários' && (
          <AreaProntuarios
            patients={pacientes}
            evolutions={apiOnline ? [] : evolucoes}
            conectado={apiOnline}
            onOpenPatient={(id) => { definirFichaInicial(id); definirSecaoAtiva('Pacientes'); }}
          />
        )}

        {secaoAtiva === 'Financeiro' && usuarioAtual.role === 'ADMIN' && (
          <AreaFinanceira ledger={LANCAMENTOS_INICIAIS} patients={pacientes} />
        )}

        {secaoAtiva === 'Relatórios' && (
          <AreaRelatorios
            sessions={sessoes}
            patients={pacientes}
            professionals={apiOnline ? profissionais : PROFISSIONAIS_INICIAIS}
            userRole={usuarioAtual.role}
            currentUserId={usuarioAtual.id}
            selectedWeekDate={dataSelecionada}
            onLoadWeeklySummary={
              token && apiOnline
                ? (dataSemana, idProfissional) =>
                    apiAgenda.obterResumoSemanal(
                      token,
                      dataSemana,
                      FUSO_HORARIO_PADRAO,
                      idProfissional,
                    )
                : undefined
            }
            onLoadMonthlySummary={
              token && apiOnline
                ? (mes, idProfissional) =>
                    apiAgenda.obterResumoMensal(
                      token,
                      mes,
                      FUSO_HORARIO_PADRAO,
                      idProfissional,
                    )
                : undefined
            }
          />
        )}

        {secaoAtiva === 'Configurações' && (
          <AreaConfiguracoes
            userRole={usuarioAtual.role}
            apiOnline={apiOnline}
            onOpenAuth={() => definirModalAutenticacaoAberto(true)}
            onReset={() => {
              definirSessoes(SESSOES_INICIAIS);
              mostrarAviso('Dados recarregados.');
            }}
          />
        )}
      </EstruturaAplicacao>

      {modalAutenticacaoAberto && (
        <ModalAutenticacao
          usuarioAtual={usuarioAtual}
          apiDisponivel={apiOnline}
          aoFechar={() => definirModalAutenticacaoAberto(false)}
          aoEntrar={async (email, senha) => {
            await autenticarNaApi(email, senha);
          }}
          aoSair={async () => {
            if (token) {
              await apiAgenda.sair(token).catch(() => undefined);
            }
            definirToken(null);
            definirApiOnline(false);
            definirUsuarioAtual(ADMIN_DEMONSTRATIVA);
            definirPacientes(PACIENTES_DEMONSTRATIVOS_INICIAIS);
            definirPacientesDaApi([]);
            definirSessoes(SESSOES_INICIAIS);
            definirPacotes(PACOTES_INICIAIS);
            definirFichaInicial(null);
            definirFiltroProfissional('');
            definirSecaoAtiva('Agenda');
            mostrarAviso('Sessão encerrada na API.');
          }}
          aoAlternarPerfilDemonstrativo={alternarPerfilDemonstrativo}
        />
      )}

      {mensagemAviso && (
        <div id="toast" role="status" style={{ display: 'block' }}>
          {mensagemAviso}
        </div>
      )}
    </>
  );
}
