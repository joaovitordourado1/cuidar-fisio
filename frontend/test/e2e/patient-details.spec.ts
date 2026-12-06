import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: /Pacientes/ }).click();
}

function input(page: Page, label: string) {
  return page.getByRole('dialog').locator('.field').filter({ hasText: label }).locator('input');
}

test('lista o responsável retornado pela API e reflete alteração e recarga', async ({ page }) => {
  await login(page);
  const row = page.locator('.list-row').filter({ hasText: 'Paciente E2E Fictício' });
  await expect(row).toContainText('Responsável E2E Fictício');
  await row.getByRole('button', { name: 'Ver ficha →' }).click();
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await input(page, 'Nome completo').fill('Paciente Atualizado Fictício');
  await input(page, 'Responsável').fill('Responsável Alterado Fictício');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '← Voltar para pacientes' }).click();
  const updatedRow = page.locator('.list-row').filter({ hasText: 'Paciente Atualizado Fictício' });
  await expect(updatedRow).toContainText('Responsável Alterado Fictício');
  await page.getByRole('button', { name: 'Restaurar dados' }).click();
  await expect(page.getByRole('status')).toHaveText('Dados atualizados pela API.');
  await expect(updatedRow).toContainText('Responsável Alterado Fictício');
});

test('mostra a mensagem específica quando o CPF já está cadastrado', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: /Novo paciente/ }).click();
  await input(page, 'Nome completo').fill('Outra Pessoa Fictícia');
  await input(page, 'Data de nascimento').fill('1990-01-01');
  await input(page, 'CPF').fill('00000000191');
  await input(page, 'Telefone').fill('85900000000');
  await input(page, 'Endereço').fill('Rua Fictícia, 200');
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Já existe um cadastro com este CPF.');
});
