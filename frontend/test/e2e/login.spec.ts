import { test, expect } from '@playwright/test';

test('administradora entra na API e consulta paciente fictício', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('CONECTADO À API')).toBeVisible();
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await expect(page.getByText('Paciente E2E Fictício')).toBeVisible();
});

test('parceira registra avaliação e encontra o histórico após novo acesso', async ({ page }) => {
  async function login() {
    await page.getByLabel('E-mail').fill('partner-e2e@example.test');
    await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('CONECTADO À API')).toBeVisible();
  }
  async function openRecord() {
    await page.getByRole('button', { name: /Prontuários/ }).click();
    await page.getByRole('button', { name: 'Abrir ficha →' }).click();
    await expect(page.getByRole('heading', { name: 'Nova avaliação clínica' })).toBeVisible();
  }
  await page.goto('/');
  await login();
  await openRecord();
  await page.getByLabel('Queixa principal').fill('Queixa de teste E2E');
  await page.getByLabel('Movimento').fill('Movimento observado no teste');
  await page.getByRole('button', { name: 'Salvar avaliação' }).click();
  await expect(page.getByText('Registro salvo no prontuário.')).toBeVisible();
  await page.reload();
  await login();
  await openRecord();
  await expect(page.getByText('Queixa de teste E2E')).toBeVisible();
});

test('demonstração exige escolha explícita e informa o modo no celular', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Cuidar' })).toBeVisible();
  await expect(page.getByText('MODO DEMONSTRAÇÃO')).toHaveCount(0);
  await page.getByRole('button', { name: 'Entrar na demonstração' }).click();
  await expect(page.getByText('MODO DEMONSTRAÇÃO')).toBeVisible();
});
