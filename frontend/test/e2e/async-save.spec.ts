import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-01T15:00:00Z'));
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
}

async function fillAppointment(page: Page, date: string) {
  await page.getByRole('button', { name: /Novo agendamento/ }).click();
  await page.getByLabel('Paciente', { exact: true }).selectOption({ label: 'Paciente E2E Fictício' });
  await page.getByLabel('Pacote de sessões').selectOption('none');
  await page.getByLabel('Local do atendimento').selectOption('CLINIC');
  await page.getByLabel('Profissional', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Data', { exact: true }).fill(date);
  await page.getByLabel('Início (horário livre)').fill('09:00');
  await page.getByLabel('Fim (horário livre)').fill('09:30');
}

test('agendamento salvo com falha de atualização pode ser consultado sem nova gravação', async ({ page }) => {
  await login(page);
  await fillAppointment(page, '2027-01-05');
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/sessions')) writes++;
  });
  await page.route('**/api/v1/sessions?*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.getByRole('button', { name: 'Criar agendamento' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Agendamento criado. Não foi possível atualizar os dados exibidos. Tente atualizar novamente.')).toBeVisible();
  expect(writes).toBe(1);
  await page.unroute('**/api/v1/sessions?*');
  await page.getByRole('button', { name: 'Atualizar dados', exact: true }).click();
  await expect(page.getByText('Agendamento criado. Não foi possível atualizar os dados exibidos. Tente atualizar novamente.')).toHaveCount(0);
  await expect(page.locator('.stat').filter({ hasText: 'Agendamentos' }).locator('strong')).toHaveText('1');
  expect(writes).toBe(1);
});

test('status salvo com falha ao carregar pacotes não é apresentado como falha de gravação', async ({ page }) => {
  await login(page);
  await fillAppointment(page, '2027-01-06');
  await page.getByRole('button', { name: 'Criar agendamento' }).click();
  await expect(page.getByText('Agendamento criado.')).toBeVisible();
  await page.locator('.schedule-item').filter({ hasText: 'Paciente E2E Fictício' }).click();
  await expect(page.getByRole('dialog').getByText(/Local: Clínica/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar sessão (liberar vaga)' })).toBeVisible();
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && request.url().endsWith('/status')) writes++;
  });
  await page.route('**/api/v1/packages', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.getByRole('button', { name: 'Cancelar sessão (liberar vaga)' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Status atualizado. Não foi possível atualizar os dados exibidos. Tente atualizar novamente.')).toBeVisible();
  expect(writes).toBe(1);
  await page.unroute('**/api/v1/packages');
  await page.getByRole('button', { name: 'Atualizar dados', exact: true }).click();
  await expect(page.getByText('Status atualizado. Não foi possível atualizar os dados exibidos. Tente atualizar novamente.')).toHaveCount(0);
  expect(writes).toBe(1);
});
