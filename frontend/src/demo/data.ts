import type { DemoPatient, DemoEntry } from '../types/demo';
import type { AuthProfessional, ProfessionalCatalogItem, ApiSession, ApiPackage } from '../types/agenda';
import { DEFAULT_TIME_ZONE } from '../lib/date-time';

export const INITIAL_PACKAGES: ApiPackage[] = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    patientId: '33333333-3333-4333-8333-333333333333',
    coverageType: 'HEALTH_PLAN',
    totalSessions: 10,
    usedSessions: 0,
    remainingSessions: 10,
    completedSessionsCount: 0,
    healthPlanBillableAbsencesCount: 0,
    consumptions: [],
  },
];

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

export const DEMO_ADMIN: AuthProfessional = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Admin Sistema',
  username: 'admin',
  role: 'ADMIN',
};

export const DEMO_USER: AuthProfessional = {
  id: '11111111-1111-4111-8111-111111111112',
  name: 'Paula (Clínica)',
  username: 'paula',
  role: 'USER',
};

export const DEMO_PARTNER: AuthProfessional = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Parceira Demo',
  username: 'parceira',
  role: 'PARTNER',
};

export const INITIAL_PROFESSIONALS: ProfessionalCatalogItem[] = [
  DEMO_ADMIN,
  DEMO_USER,
  DEMO_PARTNER,
];

export const INITIAL_SESSIONS: ApiSession[] = [
  {
    id: '55555555-5555-4555-8555-555555555555',
    patientId: '33333333-3333-4333-8333-333333333333',
    professionalId: DEMO_ADMIN.id,
    packageId: '44444444-4444-4444-8444-444444444444',
    startsAt: '2026-12-01T20:20:00.000Z',
    endsAt: '2026-12-01T20:50:00.000Z',
    timeZone: DEFAULT_TIME_ZONE,
    status: 'CONFIRMED',
  },
];

export const INITIAL_ENTRIES: DemoEntry[] = [
  {
    id: 'l1',
    date: '2026-12-01',
    description: 'Sessões de convênio — Paciente Exemplo',
    kind: 'Clínica / convênio',
    method: 'Repasse da clínica',
    value: 1200,
    status: 'Previsto',
    professional: DEMO_ADMIN.name,
  },
  {
    id: 'l2',
    date: '2026-12-02',
    description: 'Repasse parcial da clínica',
    kind: 'Repasse da clínica',
    method: 'Repasse da clínica',
    value: 1000,
    status: 'Recebido',
    professional: DEMO_ADMIN.name,
  },
  {
    id: 'l3',
    date: '2026-12-03',
    description: 'Pacote particular — Miguel Ferreira',
    kind: 'Particular / clínica',
    method: 'Pix',
    value: 800,
    status: 'Recebido',
    professional: DEMO_ADMIN.name,
  },
];
