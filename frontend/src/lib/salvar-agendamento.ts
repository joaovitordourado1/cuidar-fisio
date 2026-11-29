import { apiAgenda } from './api';
import type { DadosFormularioSessao } from '../types/agenda';

export async function salvarAgendamentoNaApi(token: string, dados: DadosFormularioSessao) {
  const { professionalId, startsAt, endsAt, timeZone } = dados;
  const horario = { professionalId, startsAt, endsAt, timeZone };

  if (dados.sessionId) {
    const sessao = await apiAgenda.reagendarSessao(token, dados.sessionId, {
      ...horario, scope: dados.scope || 'SINGLE',
    });
    const quantidade = sessao.updatedItems?.length || 1;
    const mensagem = quantidade > 1 ? `${quantidade} ocorrências da série remarcadas.` : 'Horário remarcado.';
    return { sessao, mensagem };
  }

  const atendimento = {
    ...horario,
    patientId: dados.patientId,
    ...(dados.packageId !== undefined ? { packageId: dados.packageId } : {}),
  };
  if (dados.repeatMonths) {
    const serie = await apiAgenda.criarSerie(token, { ...atendimento, repeatMonths: dados.repeatMonths });
    return { sessao: serie.items[0], mensagem: `Série semanal criada com ${serie.items.length} ocorrências.` };
  }

  const sessao = await apiAgenda.criarSessao(token, atendimento);
  return { sessao, mensagem: 'Agendamento criado.' };
}
