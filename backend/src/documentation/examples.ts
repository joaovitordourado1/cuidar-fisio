// Identificadores do seed local. Escolha um horário futuro livre ao repetir o teste.
const nextDay = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

export const timeHHMM = {
  startsAt: nextDay + 'T10:00:00-03:00',
  endsAt: nextDay + 'T10:30:00-03:00',
};

export const appointment = {
  patientId: '33333333-3333-4333-8333-333333333333',
  professionalId: '11111111-1111-4111-8111-111111111111',
  ...timeHHMM,
  timeZone: 'America/Fortaleza',
  serviceLocation: 'CLINIC',
};

export const patient = {
  name: 'Paciente Fictício',
  birthDate: '1990-05-10',
  cpf: '000.000.002-72',
  phone: '(85) 99999-9999',
  address: 'Rua Fictícia, 100',
};

export const assessment = {
  type: 'MOTOR',
  assessmentDate: '2026-11-01',
  complaint: 'Queixa fictícia',
  specific: { movement: 'Movimento fictício' },
};
