import { test, expect } from '@playwright/test';

test('login em andamento impede um segundo envio', async ({ page }) => {
  await page.goto('/');
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const waiting = new Promise<void>((resolve) => { started = resolve; });
  await page.route('**/api/v1/auth/login', async (route) => {
    started();
    await gate;
    await route.continue();
  });
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await waiting;
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
  release();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
});
