import { agendaApi } from './api';
import type { SessionFormData } from '../types/agenda';

export async function saveAppointmentToApi(token: string, data: SessionFormData) {
  const { professionalId, startsAt, endsAt, timeZone } = data;
  const timeHHMM = { professionalId, startsAt, endsAt, timeZone };

  if (data.sessionId) {
    const session = await agendaApi.rescheduleSession(token, data.sessionId, {
      ...timeHHMM, scope: data.scope || 'SINGLE',
    });
    const count = session.updatedItems?.length || 1;
    const message = count > 1 ? `${count} ocorrências da série remarcadas.` : 'Horário remarcado.';
    return { session: session, message: message };
  }

  if (!data.serviceLocation) throw new Error('Informe o local do atendimento.');

  const appointment = {
    ...timeHHMM,
    patientId: data.patientId,
    serviceLocation: data.serviceLocation,
    ...(data.packageId !== undefined ? { packageId: data.packageId } : {}),
  };
  if (data.repeatMonths) {
    const series = await agendaApi.createSeries(token, { ...appointment, repeatMonths: data.repeatMonths });
    return { session: series.items[0], message: `Série semanal criada com ${series.items.length} ocorrências.` };
  }

  const session = await agendaApi.createSession(token, appointment);
  return { session: session, message: 'Agendamento criado.' };
}
