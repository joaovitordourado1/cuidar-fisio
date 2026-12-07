const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const url = new URL(process.env.DATABASE_URL || '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.pathname !== '/cuidar_test' || process.env.NODE_ENV === 'production') {
  throw new Error('Fixtures E2E exigem banco local isolado cuidar_test.');
}
const prisma = new PrismaClient();
async function main() {
  const passwordHash = await argon2.hash('SenhaE2EFicticia123!');
  const clinicId = '11111111-1111-4111-8111-111111111111';
  for (const [id, name, role, username, email, ownerClinicId] of [
    [clinicId, 'Responsável E2E', 'USER', 'user-e2e', 'user-e2e@example.test', clinicId],
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Admin E2E', 'ADMIN', 'admin-e2e', 'admin-e2e@example.test', null],
    ['22222222-2222-4222-8222-222222222222', 'Parceira E2E', 'PARTNER', 'partner-e2e', 'partner-e2e@example.test', clinicId],
  ]) {
    await prisma.professional.create({
      data: { id, name, role, clinicId: ownerClinicId, account: { create: { username, email, passwordHash } } },
    });
  }
  await prisma.patient.create({ data: {
    id: '33333333-3333-4333-8333-333333333333', clinicId, name: 'Paciente E2E Fictício',
    birthDate: new Date('1990-01-01T00:00:00Z'), cpf: '00000000191',
    phone: '85900000000', address: 'Rua Fictícia, 100', guardian: 'Responsável E2E Fictício',
  } });
  await prisma.session.create({ data: {
    id: '44444444-4444-4444-8444-444444444444',
    patientId: '33333333-3333-4333-8333-333333333333',
    professionalId: '22222222-2222-4222-8222-222222222222',
    startsAt: new Date('2025-01-06T12:00:00Z'), endsAt: new Date('2025-01-06T12:30:00Z'),
    timeZone: 'America/Fortaleza', status: 'COMPLETED',
  } });
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
