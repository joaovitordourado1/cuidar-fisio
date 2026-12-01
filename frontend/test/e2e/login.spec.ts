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

test('financeiro conectado informa indisponibilidade sem exibir valores demonstrativos', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: /Financeiro/ }).click();
  await expect(page.getByText('O controle financeiro ainda não está disponível na conta conectada.')).toBeVisible();
  await expect(page.getByText('Lançamentos financeiros')).toHaveCount(0);
  await expect(page.getByText('Pacotes dos pacientes')).toHaveCount(0);
  await expect(page.getByText('Repasse parcial da clínica')).toHaveCount(0);
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.getByRole('button', { name: /Novo paciente/ }).click();
  await expect(page.getByText('Situação do pacote')).toHaveCount(0);
});

test('financeiro da demonstração identifica valores fictícios', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar na demonstração' }).click();
  await page.getByRole('button', { name: /Financeiro/ }).click();
  await expect(page.getByText('Demonstração com valores fictícios. O controle financeiro da conta conectada ainda não está disponível.')).toBeVisible();
  await expect(page.getByText('Repasse parcial da clínica')).toBeVisible();
});

test('uma resposta 401 bloqueia a conta e permite reautenticação', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('CONECTADO À API')).toBeVisible();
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
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('CONECTADO À API')).toBeVisible();
});

test('o prazo da sessão bloqueia a interface mesmo sem uma requisição', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByLabel('E-mail').fill('admin-e2e@example.test');
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('CONECTADO À API')).toBeVisible();
  await page.clock.fastForward('15:01');
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Agenda/ })).not.toBeVisible();
  await page.getByRole('button', { name: 'Encerrar sessão' }).click();
  await expect(page.getByRole('button', { name: 'Entrar na demonstração' })).toBeVisible();
});
