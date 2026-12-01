import { test, expect } from '@playwright/test';

test('administradora entra na API e consulta paciente fictício', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('CONECTADO À API', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await expect(page.getByText('Paciente E2E Fictício')).toBeVisible();
});

test('parceira registra avaliação e encontra o histórico após novo acesso', async ({ page }) => {
  async function login() {
    await page.getByLabel('E-mail').fill('partner-e2e@example.test');
    await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('CONECTADO À API', { exact: true })).toBeVisible();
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

test('recarregar dados conectado consulta a API sem inserir dados fictícios', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T15:00:00Z'));
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: /Configurações/ }).click();
  await page.getByRole('button', { name: 'Recarregar dados' }).click();
  await expect(page.getByRole('status')).toHaveText('Dados atualizados pela API.');
  await expect(page.getByText('CONECTADO À API', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Agenda/ }).click();
  await expect(page.locator('.stat').filter({ hasText: 'Agendamentos' }).locator('strong')).toHaveText('0');
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await expect(page.getByText('Paciente E2E Fictício')).toBeVisible();
  await expect(page.getByText('Miguel Ferreira')).toHaveCount(0);
});

test('restaurar demonstração remove evoluções criadas durante o uso', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar na demonstração' }).click();
  await page.getByRole('button', { name: /Prontuários/ }).click();
  await page.getByRole('button', { name: 'Abrir ficha →' }).first().click();
  await page.getByRole('button', { name: 'Evoluções', exact: true }).click();
  await page.getByRole('button', { name: /Nova evolução rápida/ }).click();
  await expect(page.getByText('Atividades de equilíbrio e mobilidade funcional com boa resposta.')).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar dados' }).click();
  await page.getByRole('button', { name: /Prontuários/ }).click();
  await page.getByRole('button', { name: 'Abrir ficha →' }).first().click();
  await page.getByRole('button', { name: 'Evoluções', exact: true }).click();
  await expect(page.getByText('Nenhuma evolução registrada.')).toBeVisible();
});
