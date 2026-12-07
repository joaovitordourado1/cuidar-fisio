require('dotenv/config');
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const prisma = new PrismaClient();

async function inserirDadosFicticios() {
  const banco = new URL(process.env.DATABASE_URL || '');
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]', 'db'].includes(banco.hostname) || banco.pathname !== '/cuidar_demo') {
    throw new Error('O seed de demonstração só pode ser usado no banco local cuidar_demo.');
  }
  // IDs e nomes fictícios e estáveis para documentação e testes locais.
  const paulaClinicId = '11111111-1111-4111-8111-111111111112';
  await prisma.professional.upsert({ where: { id: '11111111-1111-4111-8111-111111111111' }, update: {}, create: { id: '11111111-1111-4111-8111-111111111111', name: 'Admin Sistema', role: 'ADMIN', clinicId: null } });
  await prisma.professional.upsert({ where: { id: paulaClinicId }, update: {}, create: { id: paulaClinicId, name: 'Paula (Clínica)', role: 'USER', clinicId: paulaClinicId } });
  await prisma.professional.upsert({ where: { id: '22222222-2222-4222-8222-222222222222' }, update: {}, create: { id: '22222222-2222-4222-8222-222222222222', name: 'Parceira Demo', role: 'PARTNER', clinicId: paulaClinicId } });
  const hashAdministradora = await argon2.hash('CuidarDemo123!', { type: argon2.argon2id });
  const hashResponsavel = await argon2.hash('CuidarDemo123!', { type: argon2.argon2id });
  const hashParceira = await argon2.hash('CuidarDemo123!', { type: argon2.argon2id });
  await prisma.account.upsert({
    where: { professionalId: '11111111-1111-4111-8111-111111111111' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@example.test',
      passwordHash: hashAdministradora,
      professionalId: '11111111-1111-4111-8111-111111111111',
    },
  });
  await prisma.account.upsert({
    where: { professionalId: '11111111-1111-4111-8111-111111111112' },
    update: {},
    create: {
      username: 'paula',
      email: 'paula@example.test',
      passwordHash: hashResponsavel,
      professionalId: '11111111-1111-4111-8111-111111111112',
    },
  });
  await prisma.account.upsert({
    where: { professionalId: '22222222-2222-4222-8222-222222222222' },
    update: {},
    create: {
      username: 'parceira',
      email: 'parceira@example.test',
      passwordHash: hashParceira,
      professionalId: '22222222-2222-4222-8222-222222222222',
    },
  });
  await prisma.patient.upsert({ where: { id: '33333333-3333-4333-8333-333333333333' }, update: {}, create: { id: '33333333-3333-4333-8333-333333333333', clinicId: paulaClinicId, name: 'Paciente Exemplo', birthDate: new Date('1990-01-01T00:00:00.000Z'), cpf: '00000000191', phone: '85900000000', address: 'Rua Fictícia, 100', guardian: null } });
  await prisma.package.upsert({ where: { id: '44444444-4444-4444-8444-444444444444' }, update: {}, create: { id: '44444444-4444-4444-8444-444444444444', patientId: '33333333-3333-4333-8333-333333333333', totalSessions: 10 } });
  await prisma.session.upsert({ where: { id: '55555555-5555-4555-8555-555555555555' }, update: {}, create: { id: '55555555-5555-4555-8555-555555555555', patientId: '33333333-3333-4333-8333-333333333333', professionalId: paulaClinicId, packageId: '44444444-4444-4444-8444-444444444444', startsAt: new Date('2026-12-01T20:20:00.000Z'), endsAt: new Date('2026-12-01T20:50:00.000Z'), timeZone: 'America/Fortaleza', status: 'CONFIRMED' } });
  await prisma.session.upsert({ where: { id: '77777777-7777-4777-8777-777777777777' }, update: {}, create: { id: '77777777-7777-4777-8777-777777777777', patientId: '33333333-3333-4333-8333-333333333333', professionalId: '22222222-2222-4222-8222-222222222222', startsAt: new Date('2026-12-01T21:00:00.000Z'), endsAt: new Date('2026-12-01T21:30:00.000Z'), timeZone: 'America/Fortaleza', status: 'CONFIRMED' } });
  await prisma.assessment.upsert({ where: { id: '88888888-8888-4888-8888-888888888888' }, update: {}, create: { id: '88888888-8888-4888-8888-888888888888', patientId: '33333333-3333-4333-8333-333333333333', authorId: paulaClinicId, type: 'RESPIRATORY', assessmentDate: new Date('2026-11-01T00:00:00.000Z'), complaint: 'Queixa respiratória fictícia', history: 'Histórico fictício', goals: 'Objetivo fictício', respiratoryPattern: 'Padrão fictício', respiratoryEffort: 'Esforço fictício' } });
  await prisma.assessment.upsert({ where: { id: '99999999-9999-4999-8999-999999999999' }, update: {}, create: { id: '99999999-9999-4999-8999-999999999999', patientId: '33333333-3333-4333-8333-333333333333', authorId: '22222222-2222-4222-8222-222222222222', type: 'MOTOR', assessmentDate: new Date('2026-11-02T00:00:00.000Z'), complaint: 'Queixa motora fictícia', motorMovement: 'Movimento fictício', motorBalance: 'Equilíbrio fictício' } });
}
inserirDadosFicticios().catch((erro) => { console.error('Falha ao inserir dados fictícios:', erro); process.exitCode = 1; }).finally(() => prisma.$disconnect());
