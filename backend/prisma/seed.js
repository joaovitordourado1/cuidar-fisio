require('dotenv/config');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  // IDs e nomes fictícios e estáveis para documentação e testes locais.
  await prisma.professional.upsert({ where: { id: '11111111-1111-4111-8111-111111111111' }, update: {}, create: { id: '11111111-1111-4111-8111-111111111111', name: 'Profissional Demo', role: 'ADMIN' } });
  await prisma.professional.upsert({ where: { id: '22222222-2222-4222-8222-222222222222' }, update: {}, create: { id: '22222222-2222-4222-8222-222222222222', name: 'Parceira Demo', role: 'PARTNER' } });
  await prisma.patient.upsert({ where: { id: '33333333-3333-4333-8333-333333333333' }, update: {}, create: { id: '33333333-3333-4333-8333-333333333333', name: 'Paciente Exemplo' } });
  await prisma.package.upsert({ where: { id: '44444444-4444-4444-8444-444444444444' }, update: {}, create: { id: '44444444-4444-4444-8444-444444444444', patientId: '33333333-3333-4333-8333-333333333333', totalSessions: 10 } });
  await prisma.session.upsert({ where: { id: '55555555-5555-4555-8555-555555555555' }, update: {}, create: { id: '55555555-5555-4555-8555-555555555555', patientId: '33333333-3333-4333-8333-333333333333', professionalId: '11111111-1111-4111-8111-111111111111', packageId: '44444444-4444-4444-8444-444444444444', startsAt: new Date('2026-12-01T20:20:00.000Z'), endsAt: new Date('2026-12-01T20:50:00.000Z'), timeZone: 'America/Fortaleza', status: 'CONFIRMED' } });
}
main().catch((error) => { console.error('Falha ao inserir dados fictícios:', error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
