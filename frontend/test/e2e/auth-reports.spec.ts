import { test, expect } from '@playwright/test';

test('relatório da conta anterior não aparece após troca e falha de consulta', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  const loginResponse = page.waitForResponse((response) => response.url().endsWith('/auth/login'));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const adminToken = (await (await loginResponse).json()).accessToken as string;
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
  await page.route('**/api/v1/reports/weekly-summary?*', (route) => {
    if (route.request().headers().authorization === `Bearer ${adminToken}`) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        weekStart: '2026-11-30', weekEnd: '2026-12-06', timeZone: 'America/Fortaleza',
        scope: { role: 'ADMIN', professionalId: null },
        totals: { completed: 77, missed: 0, cancelled: 0, confirmed: 0, totalScheduled: 77 }, absentPatients: [],
      }) });
    }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/api/v1/reports/monthly-summary?*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.getByRole('button', { name: /Relatórios/ }).click();
  const completed = page.locator('.stat').filter({ hasText: 'Realizados (semana)' }).locator('strong');
  await expect(completed).toHaveText('77');
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByLabel('Nome de usuário').fill('partner-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Parceira E2E').first()).toBeVisible();
  await page.getByRole('button', { name: /Relatórios/ }).click();
  await expect(completed).toHaveCount(0);
  await expect(page.getByText('Não foi possível consultar o resumo semanal.')).toBeVisible();
});
