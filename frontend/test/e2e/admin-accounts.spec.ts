import { test, expect } from '@playwright/test';

test('administrador entra diretamente em usuários sem acesso à clínica', async ({ page }) => {
  await page.goto('/?secao=prontuarios');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Usuários e papéis' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agenda', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pacientes', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Financeiro', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '＋ Novo usuário' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Nome completo').fill('Responsável fictícia');
  await page.getByLabel('Nome de usuário (login)').fill('responsavel-teste-e2e');
  await page.getByLabel('Senha inicial (mín. 8 caracteres)').fill('SenhaFicticia123!');
  await page.getByLabel('Papel de acesso').selectOption('USER');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.getByText('Responsável fictícia')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Usuários e papéis' })).toBeVisible();
});
