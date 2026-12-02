import { test, expect, type Page } from '@playwright/test';

async function login(page: Page, email: string) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('CONECTADO À API')).toBeVisible();
}

async function openRecord(page: Page) {
  await page.getByRole('button', { name: /Prontuários/ }).click();
  await page.getByRole('button', { name: 'Abrir ficha →' }).click();
  await expect(page.getByRole('heading', { name: 'Nova avaliação clínica' })).toBeVisible();
  await expect(page.getByLabel('Queixa principal')).toBeVisible();
}

async function expireViaReload(page: Page) {
  await page.route('**/api/v1/sessions?*', (route) => route.fulfill({
    status: 401, contentType: 'application/json',
    body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Sessão expirada.', details: [] } }),
  }));
  await page.getByRole('button', { name: 'Restaurar dados' }).click();
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await page.unroute('**/api/v1/sessions?*');
}

test('rascunhos dos modelos ficam bloqueados e voltam para a mesma conta sem envio automático', async ({ page }) => {
  await page.goto('/');
  await login(page, 'admin-e2e@example.test');
  await openRecord(page);
  await page.getByLabel('Queixa principal').fill('Rascunho motor fictício');
  await page.getByLabel('Movimento').fill('Movimento fictício');
  await page.getByLabel('Modelo').selectOption('RESPIRATORY');
  await expect(page.getByLabel('Queixa principal')).toHaveValue('');
  await page.getByLabel('Queixa principal').fill('Rascunho respiratório fictício');
  await page.getByLabel('Padrão respiratório').fill('Padrão fictício');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('Rascunho respiratório fictício');
  await page.getByLabel('Modelo').selectOption('MOTOR');
  await expect(page.getByLabel('Queixa principal')).toHaveValue('Rascunho motor fictício');
  await page.getByLabel('Modelo').selectOption('RESPIRATORY');
  await expect(page.getByLabel('Queixa principal')).toHaveValue('Rascunho respiratório fictício');

  let posts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/assessments')) posts++;
  });
  await page.route('**/api/v1/patients/*/assessments', (route) => route.fulfill({
    status: 401, contentType: 'application/json',
    body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Sessão expirada.', details: [] } }),
  }));
  await page.getByRole('button', { name: 'Salvar avaliação' }).click();
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await expect(page.getByLabel('Queixa principal')).not.toBeVisible();
  await page.unroute('**/api/v1/patients/*/assessments');
  await login(page, 'admin-e2e@example.test');
  await expect(page.getByLabel('Modelo')).toHaveValue('RESPIRATORY');
  await expect(page.getByLabel('Queixa principal')).toHaveValue('Rascunho respiratório fictício');
  await expect(page.getByLabel('Padrão respiratório')).toHaveValue('Padrão fictício');
  expect(posts).toBe(1);
  await page.getByRole('button', { name: 'Salvar avaliação' }).click();
  await expect(page.getByText('Registro salvo no prontuário.')).toBeVisible();
  expect(posts).toBe(2);
});

test('entrar em outra conta descarta rascunhos bloqueados', async ({ page }) => {
  await page.goto('/');
  await login(page, 'admin-e2e@example.test');
  await openRecord(page);
  await page.getByLabel('Queixa principal').fill('Rascunho privado fictício');
  await expireViaReload(page);
  await login(page, 'partner-e2e@example.test');
  await openRecord(page);
  await expect(page.getByLabel('Queixa principal')).toHaveValue('');
  await expect(page.getByText('Rascunho privado fictício')).toHaveCount(0);
});

test('encerrar sessão descarta rascunhos mesmo ao entrar de novo na mesma conta', async ({ page }) => {
  await page.goto('/');
  await login(page, 'admin-e2e@example.test');
  await openRecord(page);
  await page.getByLabel('Queixa principal').fill('Rascunho a descartar fictício');
  await expireViaReload(page);
  await page.getByRole('button', { name: 'Encerrar sessão' }).click();
  await login(page, 'admin-e2e@example.test');
  await openRecord(page);
  await expect(page.getByLabel('Queixa principal')).toHaveValue('');
});

test('rascunho de evolução mantém atendimento e texto após reautenticação', async ({ page }) => {
  await page.goto('/');
  await login(page, 'admin-e2e@example.test');
  await openRecord(page);
  await page.getByRole('button', { name: 'Evoluções', exact: true }).click();
  await page.getByLabel('Atendimento', { exact: true }).selectOption({ index: 1 });
  const sessionId = await page.getByLabel('Atendimento', { exact: true }).inputValue();
  await page.getByLabel('Evolução da sessão').fill('Evolução em rascunho fictícia');
  await page.getByRole('button', { name: 'Avaliação', exact: true }).click();
  await page.getByRole('button', { name: 'Evoluções', exact: true }).click();
  await expect(page.getByLabel('Evolução da sessão')).toHaveValue('Evolução em rascunho fictícia');
  await expireViaReload(page);
  await login(page, 'admin-e2e@example.test');
  await expect(page.getByLabel('Atendimento', { exact: true })).toHaveValue(sessionId);
  await expect(page.getByLabel('Evolução da sessão')).toHaveValue('Evolução em rascunho fictícia');
});
