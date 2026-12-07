import { test, expect } from '@playwright/test';

for (const oldStatus of [200, 503]) {
  test(`resposta antiga da agenda (${oldStatus}) não substitui o filtro mais recente`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T15:00:00Z'));
    await page.goto('/');
    await page.getByLabel('Nome de usuário').fill('admin-e2e');
    await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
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

test('sair e entrar novamente abre a agenda da conta', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Filtrar por profissional')).toBeVisible();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Filtrar por profissional')).toHaveValue('');
});
