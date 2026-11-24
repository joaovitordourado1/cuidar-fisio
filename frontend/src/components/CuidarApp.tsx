'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  DetalheErroApi,
  SessaoApi,
  ProfissionalAutenticado,
  ItemCatalogoPaciente,
  ItemCatalogoProfissional,
  MesesRepeticao,
  Perfil,
  EscopoEdicaoSerie,
  StatusSessao,
} from '../types/agenda';
import { apiAgenda, ErroClienteApi } from '../lib/api';
import {
  montarOcorrenciasSemanaisLocais,
  FUSO_HORARIO_PADRAO,
  extrairDataCivilLocal,
  extrairHorarioLocal,
  obterSegundaFeira,
  temSobreposicaoIntervalos,
  paraDataIso,
} from '../lib/date-time';
import { EstruturaAplicacao, SecaoNavegacao } from './layout/AppShell';
import { VisaoAgenda } from './agenda/AgendaView';
import { ModalAutenticacao } from './access/AuthModal';
import {
  AreaProntuarios,
  AvaliacaoDemonstrativa,
  EvolucaoDemonstrativa,
  LancamentoDemonstrativo,
  PacienteDemonstrativo,
  AreaFinanceira,
  PACIENTES_DEMONSTRATIVOS_INICIAIS,
  AreaPacientes,
  AreaRelatorios,
  SettingsWorkspace,
} from './workspaces/SecondaryWorkspaces';

const ADMIN_DEMONSTRATIVA: ProfissionalAutenticado = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Profissional Demo',
  role: 'ADMIN',
};

const PARCEIRA_DEMONSTRATIVA: ProfissionalAutenticado = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Parceira Demo',
  role: 'PARTNER',
};

const PROFISSIONAIS_INICIAIS: ItemCatalogoProfissional[] = [ADMIN_DEMONSTRATIVA, PARCEIRA_DEMONSTRATIVA];

const SESSOES_INICIAIS: SessaoApi[] = [
  {
    id: '55555555-5555-4555-8555-555555555555',
    patientId: '33333333-3333-4333-8333-333333333333',
    professionalId: ADMIN_DEMONSTRATIVA.id,
    packageId: '44444444-4444-4444-8444-444444444444',
    startsAt: '2026-12-01T20:20:00.000Z',
    endsAt: '2026-12-01T20:50:00.000Z',
    timeZone: FUSO_HORARIO_PADRAO,
    status: 'CONFIRMED',
  },
];

const LANCAMENTOS_INICIAIS: LancamentoDemonstrativo[] = [
  {
    id: 'l1',
    date: '2026-12-01',
    description: 'Sessões de convênio — Paciente Exemplo',
    kind: 'Clínica / convênio',
    method: 'Repasse da clínica',
    value: 1200,
    status: 'Previsto',
    professional: ADMIN_DEMONSTRATIVA.name,
  },
  {
    id: 'l2',
    date: '2026-12-02',
    description: 'Repasse parcial da clínica',
    kind: 'Repasse da clínica',
    method: 'Repasse da clínica',
    value: 1000,
    status: 'Recebido',
    professional: ADMIN_DEMONSTRATIVA.name,
  },
  {
    id: 'l3',
    date: '2026-12-03',
    description: 'Pacote particular — Miguel Ferreira',
    kind: 'Particular / clínica',
    method: 'Pix',
    value: 800,
    status: 'Recebido',
    professional: ADMIN_DEMONSTRATIVA.name,
  },
];

export function CuidarApp() {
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
    async (email: string, senha: string, silencioso = false) => {
      const respostaLogin = await apiAgenda.entrar(email, senha);
      if (
        respostaLogin.professional.role === 'PARTNER' &&
        ['Financeiro', 'Relatórios'].includes(secaoAtiva)
      ) {
        definirSecaoAtiva('Agenda');
      }

      const [respostaPacientes, respostaProfissionais] = await Promise.all([
        apiAgenda.listarPacientes(respostaLogin.accessToken),
        apiAgenda.listarProfissionais(respostaLogin.accessToken),
      ]);
      definirPacientesDaApi(respostaPacientes.items);
      definirToken(respostaLogin.accessToken);
      definirUsuarioAtual(respostaLogin.professional);
      definirApiOnline(true);

      if (respostaPacientes.items.length > 0) {
        definirPacientes((anterior) => {
          const idsExistentes = new Set(anterior.map((p) => p.id));
          const extra: PacienteDemonstrativo[] = respostaPacientes.items
            .filter((p) => !idsExistentes.has(p.id))
            .map((p) => ({
              id: p.id,
              name: p.name,
              birth: '2019-05-10',
              cpf: '',
              phone: '',
              responsible: '',
              address: 'Irecê - BA',
              plan: 'Particular',
              used: 0,
              total: 10,
              paid: true,
            }));
          return [...anterior, ...extra];
        });
      }
      definirProfissionais(respostaProfissionais.items);

      const filtroUtilizado = respostaLogin.professional.role === 'PARTNER' ? '' : filtroProfissional;
      await buscarSemanaNaApi(respostaLogin.accessToken, dataSelecionada, filtroUtilizado);
      if (!silencioso) {
        mostrarAviso(`Conectada como ${respostaLogin.professional.name}.`);
      }
    },
    [secaoAtiva, buscarSemanaNaApi, filtroProfissional, dataSelecionada, mostrarAviso],
  );

  // Auto-conecta na API local ao iniciar se o backend estiver rodando
  useEffect(() => {
    void autenticarNaApi('admin@example.test', 'CuidarDemo123!', true).catch(() => {
      definirApiOnline(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const criarOuReagendar = async (dadosEnvio: {
    sessionId?: string;
    patientId: string;
    professionalId: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
    repeatMonths?: MesesRepeticao;
    scope?: EscopoEdicaoSerie;
  }) => {
    if (token && apiOnline) {
      if (dadosEnvio.sessionId) {
        const salvo = await apiAgenda.reagendarSessao(token, dadosEnvio.sessionId, {
          startsAt: dadosEnvio.startsAt,
          endsAt: dadosEnvio.endsAt,
          timeZone: dadosEnvio.timeZone,
          professionalId: dadosEnvio.professionalId,
          scope: dadosEnvio.scope || 'SINGLE',
        });
        const proximaData = extrairDataCivilLocal(salvo.startsAt, salvo.timeZone);
        definirDataSelecionada(proximaData);
        await buscarSemanaNaApi(
          token,
          proximaData,
          usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
        );
        const quantidade = salvo.updatedItems?.length || 1;
        mostrarAviso(
          quantidade > 1 ? `${quantidade} ocorrências da série remarcadas.` : 'Horário remarcado.',
        );
        return;
      }

      if (dadosEnvio.repeatMonths && dadosEnvio.repeatMonths > 0) {
        const respostaSerie = await apiAgenda.criarSerie(token, {
          patientId: dadosEnvio.patientId,
          professionalId: dadosEnvio.professionalId,
          startsAt: dadosEnvio.startsAt,
          endsAt: dadosEnvio.endsAt,
          timeZone: dadosEnvio.timeZone,
          repeatMonths: dadosEnvio.repeatMonths as 1 | 2 | 3,
        });
        const primeiro = respostaSerie.items[0];
        const proximaData = extrairDataCivilLocal(primeiro.startsAt, primeiro.timeZone);
        definirDataSelecionada(proximaData);
        await buscarSemanaNaApi(
          token,
          proximaData,
          usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
        );
        mostrarAviso(`Série semanal criada com ${respostaSerie.items.length} ocorrências.`);
        return;
      }

      const salvo = await apiAgenda.criarSessao(token, {
        patientId: dadosEnvio.patientId,
        professionalId: dadosEnvio.professionalId,
        startsAt: dadosEnvio.startsAt,
        endsAt: dadosEnvio.endsAt,
        timeZone: dadosEnvio.timeZone,
      });
      const proximaData = extrairDataCivilLocal(salvo.startsAt, salvo.timeZone);
      definirDataSelecionada(proximaData);
      await buscarSemanaNaApi(
        token,
        proximaData,
        usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
      );
      mostrarAviso('Agendamento criado.');
      return;
    }

    // Fallback local com a mesma regra de intervalo semiaberto [startsAt, endsAt) e suporte a séries
    if (usuarioAtual.role === 'PARTNER' && dadosEnvio.professionalId !== usuarioAtual.id) {
      throw new Error('Acesso negado: você só pode alterar a própria agenda.');
    }

    const inicioUtc = new Date(dadosEnvio.startsAt).toISOString();
    const fimUtc = new Date(dadosEnvio.endsAt).toISOString();

    if (!dadosEnvio.sessionId && dadosEnvio.repeatMonths && dadosEnvio.repeatMonths > 0) {
      if (usuarioAtual.role !== 'ADMIN') {
        throw new Error('Apenas a administradora pode criar séries recorrentes.');
      }
      const dataCivil = extrairDataCivilLocal(inicioUtc, dadosEnvio.timeZone);
      const horarioInicio = extrairHorarioLocal(inicioUtc, dadosEnvio.timeZone);
      const horarioFim = extrairHorarioLocal(fimUtc, dadosEnvio.timeZone);
      const ocorrencias = montarOcorrenciasSemanaisLocais(
        dataCivil,
        horarioInicio,
        horarioFim,
        dadosEnvio.repeatMonths as 1 | 2 | 3,
      );

      const conflitos: DetalheErroApi[] = [];
      ocorrencias.forEach((ocorrencia, indice) => {
        const correspondencia = sessoes.find(
          (s) =>
            s.professionalId === dadosEnvio.professionalId &&
            s.status !== 'CANCELLED' &&
            temSobreposicaoIntervalos(ocorrencia.startsAt, ocorrencia.endsAt, s.startsAt, s.endsAt),
        );
        if (correspondencia) {
          conflitos.push({
            field: `occurrences[${indice}]`,
            message: 'Conflito de horário.',
            startsAt: ocorrencia.startsAt,
            endsAt: ocorrencia.endsAt,
            conflictingSessionId: correspondencia.id,
          });
        }
      });

      if (conflitos.length > 0) {
        throw new ErroClienteApi(409, {
          error: {
            code: 'SCHEDULE_CONFLICT',
            message: `Conflito de horário em ${conflitos.length} ocorrência(s) da série.`,
            details: conflitos,
          },
        });
      }

      const idSerie = crypto.randomUUID();
      const listaCriada: SessaoApi[] = ocorrencias.map((ocorrencia) => ({
        id: crypto.randomUUID(),
        patientId: dadosEnvio.patientId,
        professionalId: dadosEnvio.professionalId,
        packageId: null,
        seriesId: idSerie,
        startsAt: ocorrencia.startsAt,
        endsAt: ocorrencia.endsAt,
        timeZone: dadosEnvio.timeZone,
        status: 'CONFIRMED',
      }));
      definirSessoes((anterior) => [...anterior, ...listaCriada]);
      definirDataSelecionada(dataCivil);
      mostrarAviso(`Série semanal criada com ${listaCriada.length} ocorrências.`);
      return;
    }

    if (dadosEnvio.sessionId) {
      const ancora = sessoes.find((s) => s.id === dadosEnvio.sessionId);
      if (!ancora) return;
      const escopo = dadosEnvio.scope || 'SINGLE';

      if (escopo !== 'SINGLE' && ancora.seriesId) {
        const diferencaMs = new Date(inicioUtc).getTime() - new Date(ancora.startsAt).getTime();
        const duracaoMs = new Date(fimUtc).getTime() - new Date(inicioUtc).getTime();
        const destinos = sessoes.filter((s) => {
          if (s.seriesId !== ancora.seriesId || s.status !== 'CONFIRMED') return false;
          if (s.id === ancora.id) return true;
          if (escopo === 'THIS_AND_FUTURE') return s.startsAt >= ancora.startsAt;
          return true;
        });
        const idsDestino = new Set(destinos.map((t) => t.id));
        const conflitos: DetalheErroApi[] = [];

        const deslocado = destinos.map((t) => {
          const nextS = new Date(new Date(t.startsAt).getTime() + diferencaMs).toISOString();
          const nextE = new Date(new Date(nextS).getTime() + duracaoMs).toISOString();
          const correspondencia = sessoes.find(
            (outro) =>
              !idsDestino.has(outro.id) &&
              outro.professionalId === dadosEnvio.professionalId &&
              outro.status !== 'CANCELLED' &&
              temSobreposicaoIntervalos(nextS, nextE, outro.startsAt, outro.endsAt),
          );
          if (correspondencia) {
            conflitos.push({
              field: 'startsAt',
              message: 'Conflito de horário.',
              startsAt: nextS,
              endsAt: nextE,
              conflictingSessionId: correspondencia.id,
            });
          }
          return { id: t.id, startsAt: nextS, endsAt: nextE };
        });

        if (conflitos.length > 0) {
          throw new ErroClienteApi(409, {
            error: {
              code: 'SCHEDULE_CONFLICT',
              message: `Conflito de horário em ${conflitos.length} ocorrência(s) da série.`,
              details: conflitos,
            },
          });
        }

        const mapaDeslocamentos = new Map(deslocado.map((item) => [item.id, item]));
        definirSessoes((anterior) =>
          anterior.map((s) => {
            const up = mapaDeslocamentos.get(s.id);
            return up
              ? {
                  ...s,
                  professionalId: dadosEnvio.professionalId,
                  startsAt: up.startsAt,
                  endsAt: up.endsAt,
                  timeZone: dadosEnvio.timeZone,
                }
              : s;
          }),
        );
        definirDataSelecionada(extrairDataCivilLocal(inicioUtc, dadosEnvio.timeZone));
        mostrarAviso(`${deslocado.length} ocorrências da série remarcadas.`);
        return;
      }
    }

    const conflito = sessoes.find(
      (s) =>
        s.id !== dadosEnvio.sessionId &&
        s.professionalId === dadosEnvio.professionalId &&
        s.status !== 'CANCELLED' &&
        temSobreposicaoIntervalos(inicioUtc, fimUtc, s.startsAt, s.endsAt),
    );
    if (conflito) {
      throw new Error('Horário indisponível para a profissional.');
    }

    if (dadosEnvio.sessionId) {
      definirSessoes((anterior) =>
        anterior.map((s) =>
          s.id === dadosEnvio.sessionId
            ? {
                ...s,
                professionalId: dadosEnvio.professionalId,
                startsAt: inicioUtc,
                endsAt: fimUtc,
                timeZone: dadosEnvio.timeZone,
              }
            : s,
        ),
      );
      mostrarAviso('Horário remarcado.');
    } else {
      const criado: SessaoApi = {
        id: crypto.randomUUID(),
        patientId: dadosEnvio.patientId,
        professionalId: dadosEnvio.professionalId,
        packageId: null,
        seriesId: null,
        startsAt: inicioUtc,
        endsAt: fimUtc,
        timeZone: dadosEnvio.timeZone,
        status: 'CONFIRMED',
      };
      definirSessoes((anterior) => [...anterior, criado]);
      mostrarAviso('Agendamento criado.');
    }
    definirDataSelecionada(extrairDataCivilLocal(inicioUtc, dadosEnvio.timeZone));
  };

  const atualizarStatus = async (
    idSessao: string,
    proximoStatus: StatusSessao,
    escopo: EscopoEdicaoSerie = 'SINGLE',
  ) => {
    if (token && apiOnline) {
      const resposta = await apiAgenda.atualizarStatusSessao(token, idSessao, proximoStatus, escopo);
      await buscarSemanaNaApi(
        token,
        dataSelecionada,
        usuarioAtual.role === 'PARTNER' ? '' : filtroProfissional,
      );
      const quantidade = resposta.updatedItems?.length || 1;
      mostrarAviso(
        quantidade > 1 ? `${quantidade} ocorrências da série atualizadas.` : 'Status atualizado.',
      );
      return;
    }

    const destino = sessoes.find((s) => s.id === idSessao);
    if (!destino) return;

    if (destino.status !== 'CONFIRMED') {
      throw new Error('Atendimento já encerrado (Realizado, Faltou ou Desmarcado) não pode mais ser alterado.');
    }

    if (usuarioAtual.role === 'PARTNER' && destino.professionalId !== usuarioAtual.id) {
      throw new Error('Acesso negado: você só pode alterar a própria agenda.');
    }

    const agoraIso = new Date().toISOString();

    if (escopo !== 'SINGLE' && destino.seriesId && proximoStatus === 'CANCELLED') {
      definirSessoes((anterior) =>
        anterior.map((s) => {
          if (s.seriesId !== destino.seriesId || s.status !== 'CONFIRMED') return s;
          if (escopo === 'THIS_AND_FUTURE' && s.startsAt < destino.startsAt) return s;
          return {
            ...s,
            status: 'CANCELLED',
            statusUpdatedAt: agoraIso,
            statusUpdatedById: usuarioAtual.id,
          };
        }),
      );
      mostrarAviso('Ocorrências da série canceladas.');
      return;
    }

    definirSessoes((anterior) =>
      anterior.map((s) =>
        s.id === idSessao
          ? {
              ...s,
              status: proximoStatus,
              statusUpdatedAt: agoraIso,
              statusUpdatedById: usuarioAtual.id,
            }
          : s,
      ),
    );
    mostrarAviso('Status atualizado.');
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
      if (['Financeiro', 'Relatórios'].includes(secaoAtiva)) {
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
        aoSelecionarSecao={definirSecaoAtiva}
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
            pacientes={pacientes}
            sessoes={sessoes}
            avaliacoes={avaliacoes}
            evolucoes={evolucoes}
            perfilUsuario={usuarioAtual.role}
            aoSalvarPaciente={(paciente) => {
              definirPacientes((anterior) => {
                const existe = anterior.some((p) => p.id === paciente.id);
                return existe
                  ? anterior.map((p) => (p.id === paciente.id ? paciente : p))
                  : [...anterior, paciente];
              });
              mostrarAviso('Paciente salvo.');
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
            evolutions={evolucoes}
            onOpenPatient={() => definirSecaoAtiva('Pacientes')}
          />
        )}

        {secaoAtiva === 'Financeiro' && usuarioAtual.role === 'ADMIN' && (
          <AreaFinanceira ledger={LANCAMENTOS_INICIAIS} patients={pacientes} />
        )}

        {secaoAtiva === 'Relatórios' && usuarioAtual.role === 'ADMIN' && (
          <AreaRelatorios sessions={sessoes} />
        )}

        {secaoAtiva === 'Configurações' && (
          <SettingsWorkspace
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
