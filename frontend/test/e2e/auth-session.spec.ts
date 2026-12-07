import { test, expect } from '@playwright/test';

test('uma resposta 401 bloqueia a conta e permite reautenticação', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
  await page.route('**/api/v1/sessions?*', (route) => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Sessão expirada.', details: [] } }),
  }));
  await page.getByRole('button', { name: 'Restaurar dados' }).click();
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Agenda/ })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar na demonstração' })).toHaveCount(0);
  await page.unroute('**/api/v1/sessions?*');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
});

test('o prazo da sessão bloqueia a interface mesmo sem uma requisição', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
  await page.clock.fastForward('15:01');
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Agenda/ })).not.toBeVisible();
  await page.getByRole('button', { name: 'Encerrar sessão' }).click();
  await expect(page.getByRole('button', { name: 'Entrar na demonstração' })).toBeVisible();
});

test('trocar de conta limpa o filtro e ignora respostas pendentes da conta anterior', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T15:00:00Z'));
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();

  await page.getByLabel('Escolher data').fill('2025-01-06');
  let releaseResponse!: () => void;
  let requestStarted!: () => void;
  const responseGate = new Promise<void>((resolve) => { releaseResponse = resolve; });
  const started = new Promise<void>((resolve) => { requestStarted = resolve; });
  await page.route('**/api/v1/sessions?*', async (route) => {
    if (!new URL(route.request().url()).searchParams.has('professionalId')) return route.continue();
    requestStarted();
    await responseGate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{
      id: '55555555-5555-4555-8555-555555555555', patientId: '33333333-3333-4333-8333-333333333333',
      professionalId: '22222222-2222-4222-8222-222222222222', packageId: null,
      startsAt: '2026-12-01T15:00:00.000Z', endsAt: '2026-12-01T15:30:00.000Z',
      timeZone: 'America/Fortaleza', status: 'CONFIRMED',
    }] }) });
  });
  await page.getByLabel('Filtrar por profissional').selectOption('11111111-1111-4111-8111-111111111111');
  await started;
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByLabel('Nome de usuário').fill('partner-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Parceira E2E').first()).toBeVisible();
  const delayedResponse = page.waitForResponse((response) =>
    response.url().includes('/api/v1/sessions?') && new URL(response.url()).searchParams.has('professionalId'));
  releaseResponse();
  await delayedResponse;
  await page.unrouteAll({ behavior: 'wait' });
  await expect(page.locator('.stat').filter({ hasText: 'Agendamentos' }).locator('strong')).toHaveText('0');
  await expect(page.getByLabel('Escolher data')).toHaveValue('2026-12-01');
  await expect(page.getByLabel('Filtrar por profissional')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Filtrar por profissional')).toHaveValue('');
});
