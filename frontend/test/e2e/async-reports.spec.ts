import { test, expect } from '@playwright/test';

test('relatórios conectados exibem erros, permitem nova consulta e não usam dados parciais da agenda', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-01-06T15:00:00Z'));
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Realizados' }).locator('strong')).toHaveText('1');

  let failWeekly = true;
  let failMonthly = true;
  let releaseWeek!: () => void;
  const gate = new Promise<void>((resolve) => { releaseWeek = resolve; });
  let releaseOldWeek!: () => void;
  let oldWeekStarted!: () => void;
  const oldGate = new Promise<void>((resolve) => { releaseOldWeek = resolve; });
  const oldStarted = new Promise<void>((resolve) => { oldWeekStarted = resolve; });
  await page.route('**/api/v1/reports/weekly-summary?*', async (route) => {
    const week = new URL(route.request().url()).searchParams.get('week');
    if (failWeekly) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    if (week === '2025-01-13') await gate;
    if (week === '2025-01-20') { oldWeekStarted(); await oldGate; }
    const completed = week === '2025-01-13' ? 3 : week === '2025-01-20' ? 6 : week === '2025-01-27' ? 5 : 0;
    const weekEnd = week === '2025-01-13' ? '2025-01-19' : week === '2025-01-20' ? '2025-01-26' : week === '2025-01-27' ? '2025-02-02' : '2025-01-12';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      weekStart: week, weekEnd,
      timeZone: 'America/Fortaleza', scope: { role: 'ADMIN', professionalId: null },
      totals: { completed, missed: 0, cancelled: 0, confirmed: 0, totalScheduled: completed }, absentPatients: [],
    }) });
  });
  await page.route('**/api/v1/reports/monthly-summary?*', (route) => {
    if (failMonthly) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      month: '2025-01', timeZone: 'America/Fortaleza', scope: { role: 'ADMIN', professionalId: null },
      totals: { completed: 4, missed: 0, cancelled: 0, confirmed: 0, totalScheduled: 4 },
    }) });
  });
  await page.getByRole('button', { name: /Relatórios/ }).click();
  await expect(page.getByText('Não foi possível consultar o resumo semanal.')).toBeVisible();
  await expect(page.getByText('Não foi possível consultar o resumo mensal.')).toBeVisible();
  await expect(page.getByText('Realizados (semana)')).toHaveCount(0);
  await expect(page.getByText('Total no mês')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Imprimir/ })).toBeDisabled();

  failWeekly = false;
  await page.getByRole('button', { name: 'Tentar novamente resumo semanal' }).click();
  const weeklyCount = page.locator('.stat').filter({ hasText: 'Realizados (semana)' }).locator('strong');
  await expect(weeklyCount).toHaveText('0');
  await expect(page.getByText('Nenhum atendimento na semana selecionada.')).toBeVisible();
  await expect(page.getByText('Não foi possível consultar o resumo mensal.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Imprimir/ })).toBeDisabled();

  failMonthly = false;
  await page.getByRole('button', { name: 'Tentar novamente resumo mensal' }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Total no mês' }).locator('strong')).toHaveText('4');
  await expect(page.getByRole('button', { name: /Imprimir/ })).toBeEnabled();

  await page.getByLabel('Semana de referência').fill('2025-01-13');
  await expect(page.getByText('Carregando resumo semanal…')).toBeVisible();
  await expect(page.getByText('Realizados (semana)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Imprimir/ })).toBeDisabled();
  releaseWeek();
  await expect(weeklyCount).toHaveText('3');
  await expect(page.getByRole('button', { name: /Imprimir/ })).toBeEnabled();

  await page.getByLabel('Semana de referência').fill('2025-01-20');
  await oldStarted;
  await page.getByLabel('Semana de referência').fill('2025-01-27');
  await expect(weeklyCount).toHaveText('5');
  const oldResponse = page.waitForResponse((response) =>
    response.url().includes('/reports/weekly-summary?') && new URL(response.url()).searchParams.get('week') === '2025-01-20');
  releaseOldWeek();
  await oldResponse;
  await page.unrouteAll({ behavior: 'wait' });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
  await expect(weeklyCount).toHaveText('5');
});
