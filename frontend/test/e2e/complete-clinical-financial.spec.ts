import { test, expect, type Page } from '@playwright/test';

async function loginAs(page: Page, username: string) {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill(username);
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: /Agenda/ })).toBeVisible();
}

test('jornada financeira manual completa (título, liquidação parcial, estorno auditado) e isolamento por perfil', async ({ page }) => {
  await loginAs(page, 'admin-e2e');
  await page.getByRole('button', { name: /Financeiro/ }).click();
  await expect(page.getByText(/Valores operacionais reais da API/)).toBeVisible();

  // Cria título a receber
  await page.getByLabel('Contraparte').fill('Paciente E2E Fictício');
  await page.getByLabel('Descrição').fill('Pacote particular E2E');
  await page.getByLabel('Valor (R$)').fill('250,00');
  await page.getByRole('button', { name: 'Criar título financeiro' }).click();

  await expect(page.getByText('Pacote particular E2E · Paciente E2E Fictício')).toBeVisible();
  await expect(page.getByText('Em aberto', { exact: true })).toBeVisible();

  // Registra liquidação parcial (R$ 150,00)
  await page.getByRole('button', { name: 'Registrar liquidação' }).first().click();
  const settleInput = page.getByLabel('Valor da liquidação (R$)');
  await settleInput.fill('150,00');
  await page.getByRole('button', { name: 'Confirmar liquidação' }).click();

  await expect(page.getByText('Parcial', { exact: true })).toBeVisible();
  await expect(page.getByText(/Liquidação · .*R\$\s*150,00/)).toBeVisible();

  // Registra estorno auditado (R$ 50,00) com motivo obrigatório
  await page.getByRole('button', { name: 'Estornar' }).first().click();
  await page.getByLabel('Valor do estorno (R$)').fill('50,00');
  await page.getByLabel('Motivo do estorno').fill('Ajuste de lançamento E2E');
  await page.getByRole('button', { name: 'Confirmar estorno' }).click();

  await expect(page.getByText(/Motivo: Ajuste de lançamento E2E/).first()).toBeVisible();
  await expect(page.getByText(/Estorno · .*R\$\s*50,00/).first()).toBeVisible();

  // Parceira não vê Financeiro na interface
  await page.getByRole('button', { name: 'Role de acesso' }).click();
  await page.getByRole('button', { name: 'Encerrar sessão' }).click();
  await loginAs(page, 'partner-e2e');
  await expect(page.getByRole('button', { name: /Financeiro/ })).toHaveCount(0);

  // Parceira acessa Prontuários e vê o painel de pendências de evolução no seu escopo
  await page.getByRole('button', { name: /Prontuários/ }).click();
  await expect(page.getByText('Atendimentos realizados pendentes de evolução')).toBeVisible();
});
