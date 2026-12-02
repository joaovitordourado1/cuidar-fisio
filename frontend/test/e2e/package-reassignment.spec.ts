import { test, expect } from '@playwright/test';

test('demonstração atualiza saldo e registra correção de pacote', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T22:00:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: /Entrar na demonstração/ }).click();
  await page.locator('.schedule-item').filter({ hasText: 'Paciente Exemplo' }).click();
  await page.getByRole('radio', { name: 'Realizado' }).click();
  await page.getByRole('button', { name: 'Salvar status' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.schedule-item').filter({ hasText: 'Paciente Exemplo' }).click();
  await expect(page.getByRole('dialog')).toContainText('1/10 sessões utilizadas');
  await page.getByLabel('Alterar pacote').selectOption('none');
  await page.getByLabel('Justificativa da correção').fill('Vínculo corrigido');
  await page.getByRole('button', { name: 'Salvar pacote' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.schedule-item').filter({ hasText: 'Paciente Exemplo' }).click();
  await expect(page.getByRole('dialog')).toContainText('Vínculo corrigido');
  await expect(page.getByRole('dialog')).toContainText('Sessão avulsa');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).last().click();
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.locator('.list-row').filter({ hasText: 'Paciente Exemplo' }).getByRole('button', { name: 'Ver ficha →' }).click();
  await expect(page.getByText('10 sessões restantes')).toBeVisible();
});

test('conta conectada corrige pacote de sessão encerrada com histórico', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.locator('.list-row').filter({ hasText: 'Paciente E2E Fictício' }).getByRole('button', { name: 'Ver ficha →' }).click();
  await page.getByRole('button', { name: 'Novo pacote' }).click();
  await page.getByLabel('Modalidade de cobertura').selectOption('PRIVATE');
  await page.getByLabel('Total de sessões').fill('7');
  await page.getByRole('dialog').getByRole('button', { name: 'Criar pacote' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /Agenda/ }).click();
  await page.getByLabel('Escolher data').fill('2025-01-06');
  await page.locator('.schedule-item').filter({ hasText: 'Paciente E2E Fictício' }).click();
  await page.getByLabel('Alterar pacote').selectOption({ label: 'Particular · 7 restantes' });
  await page.getByLabel('Justificativa da correção').fill('Vínculo informado');
  await page.getByRole('button', { name: 'Salvar pacote' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.schedule-item').filter({ hasText: 'Paciente E2E Fictício' }).click();
  await expect(page.getByRole('dialog')).toContainText('Vínculo informado');
  await expect(page.getByRole('dialog')).toContainText('1/7 sessões utilizadas');
});
