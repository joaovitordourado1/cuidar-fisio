import { test, expect } from '@playwright/test';

test('uma tentativa de login antiga não substitui a conta escolhida depois', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Filtrar por profissional')).toBeVisible();

  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const waiting = new Promise<void>((resolve) => { started = resolve; });
  await page.route('**/api/v1/auth/login', async (route) => {
    if (route.request().postDataJSON().email !== 'partner-e2e@example.test') return route.continue();
    started();
    await gate;
    return route.continue();
  });
  await page.getByRole('button', { name: 'Role de acesso' }).click();
  await page.getByLabel('E-mail').fill('partner-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar na API' }).click();
  await waiting;
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).first()).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.fastForward('15:01');
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Filtrar por profissional')).toBeVisible();
  const oldLogin = page.waitForResponse((response) => response.url().endsWith('/auth/login') && response.request().postDataJSON().email === 'partner-e2e@example.test');
  const oldLogout = page.waitForResponse((response) => response.url().endsWith('/auth/logout'));
  release();
  await oldLogin;
  await oldLogout;
  await page.unrouteAll({ behavior: 'wait' });
  await expect(page.getByLabel('Filtrar por profissional')).toBeVisible();
  await expect(page.locator('.profile')).toContainText('Admin E2E');
});
