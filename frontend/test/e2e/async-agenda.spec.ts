import { test, expect } from '@playwright/test';

for (const oldStatus of [200, 503]) {
  test(`resposta antiga da agenda (${oldStatus}) não substitui o filtro mais recente`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T15:00:00Z'));
    await page.goto('/');
    await page.getByLabel('E-mail').fill('admin-e2e@example.test');
    await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByLabel('Filtrar por profissional')).toBeVisible();

    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const waiting = new Promise<void>((resolve) => { started = resolve; });
    await page.route('**/api/v1/sessions?*', async (route) => {
      const professional = new URL(route.request().url()).searchParams.get('professionalId');
      if (professional === '11111111-1111-4111-8111-111111111111') {
        started();
        await gate;
        return route.fulfill({ status: oldStatus, contentType: 'application/json', body: JSON.stringify({ items: [] }) });
      }
      if (professional === '22222222-2222-4222-8222-222222222222') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{
          id: '55555555-5555-4555-8555-555555555555', patientId: '33333333-3333-4333-8333-333333333333',
          professionalId: professional, packageId: null, startsAt: '2026-12-01T15:00:00.000Z',
          endsAt: '2026-12-01T15:30:00.000Z', timeZone: 'America/Fortaleza', status: 'CONFIRMED',
        }] }) });
      }
      return route.continue();
    });
    const filter = page.getByLabel('Filtrar por profissional');
    await filter.selectOption('11111111-1111-4111-8111-111111111111');
    await waiting;
    await filter.selectOption('22222222-2222-4222-8222-222222222222');
    const count = page.locator('.stat').filter({ hasText: 'Agendamentos' }).locator('strong');
    await expect(count).toHaveText('1');
    const oldResponse = page.waitForResponse((response) =>
      new URL(response.url()).searchParams.get('professionalId') === '11111111-1111-4111-8111-111111111111');
    release();
    await oldResponse;
    await page.unrouteAll({ behavior: 'wait' });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
    await expect(count).toHaveText('1');
    await expect(filter).toHaveValue('22222222-2222-4222-8222-222222222222');
    await expect(page.getByText('Falha ao filtrar agenda por profissional.')).toHaveCount(0);
  });
}

test('uma seleção feita durante o login é consultada novamente para a sessão renovada', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T15:00:00Z'));
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  const initialLogin = page.waitForResponse((response) => response.url().endsWith('/auth/login'));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const oldToken = (await (await initialLogin).json()).accessToken as string;
  await expect(page.getByLabel('Escolher data')).toBeVisible();

  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const waiting = new Promise<void>((resolve) => { started = resolve; });
  await page.route('**/api/v1/sessions?*', async (route) => {
    const request = route.request();
    if (request.headers().authorization !== `Bearer ${oldToken}` && new URL(request.url()).searchParams.get('week') === '2026-12-01') {
      started();
      await gate;
    }
    return route.continue();
  });
  await page.getByRole('button', { name: 'Role de acesso' }).click();
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar na API' }).click();
  await waiting;
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).first().click();
  await page.getByLabel('Escolher data').fill('2025-01-06');
  const count = page.locator('.stat').filter({ hasText: 'Agendamentos' }).locator('strong');
  await expect(count).toHaveText('1');
  const updatedWeek = page.waitForResponse((response) =>
    response.url().includes('/api/v1/sessions?') &&
    new URL(response.url()).searchParams.get('week') === '2025-01-06' &&
    response.request().headers().authorization !== `Bearer ${oldToken}`);
  release();
  await updatedWeek;
  await page.unrouteAll({ behavior: 'wait' });
  await expect(page.getByLabel('Escolher data')).toHaveValue('2025-01-06');
  await expect(count).toHaveText('1');
});
