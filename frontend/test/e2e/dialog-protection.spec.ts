import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
}

test('no celular, confirmar descarte preserva edição e devolve foco ao botão', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await login(page);
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: /Pacientes/ }).click();
  const opener = page.getByRole('button', { name: /Novo paciente/ });
  await opener.click();
  const name = page.getByLabel('Nome completo');
  await expect(name).toBeFocused();
  await name.fill('Paciente Fictício');
  await page.keyboard.press('Escape');
  const confirmation = page.getByRole('alertdialog', { name: 'Descartar alterações?' });
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole('button', { name: 'Continuar editando' })).toBeFocused();
  await confirmation.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(name).toHaveValue('Paciente Fictício');
  await page.keyboard.press('Escape');
  await confirmation.getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('formulário não fecha durante gravação pendente', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.getByRole('button', { name: /Novo paciente/ }).click();
  await page.getByLabel('Nome completo').fill('Paciente Fictício');
  await page.getByLabel('Data de nascimento').fill('1990-01-01');
  await page.getByLabel('CPF').fill('00000000191');
  await page.getByLabel('Telefone').fill('85900000000');
  await page.getByLabel('Endereço').fill('Rua Fictícia, 100');
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const waiting = new Promise<void>((resolve) => { started = resolve; });
  await page.route('**/api/v1/patients', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    started();
    await gate;
    return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({
      error: { code: 'PATIENT_CONFLICT', message: 'Já existe um cadastro com este CPF.', details: [] },
    }) });
  });
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await waiting;
  const dialog = page.getByRole('dialog', { name: 'Novo paciente' });
  await expect(dialog.getByRole('button', { name: 'Fechar' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog.getByRole('alert')).toHaveText('Já existe um cadastro com este CPF.');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(dialog).toHaveCount(0);
});

test('agendamento e pacote pedem confirmação para abandonar alterações', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: /Novo agendamento/ }).click();
  await page.getByLabel('Início (horário livre)').fill('09:00');
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page.getByLabel('Início (horário livre)')).toHaveValue('09:00');
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar alterações' }).click();

  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.getByRole('button', { name: 'Ver ficha →' }).click();
  await page.getByRole('button', { name: 'Novo pacote' }).click();
  await page.getByLabel('Total de sessões').fill('12');
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page.getByLabel('Total de sessões')).toHaveValue('12');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('cancelar uma correção alterada exige confirmação e mantém a ficha aberta', async ({ page }) => {
  await login(page);
  await page.getByLabel('Escolher data').fill('2025-01-06');
  await page.locator('.schedule-item').filter({ hasText: 'Paciente E2E Fictício' }).click();
  await page.getByRole('button', { name: 'Corrigir status e saldo' }).click();
  await page.getByRole('radio', { name: 'Faltou' }).click();
  await page.getByRole('button', { name: 'Cancelar correção' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page.getByRole('radio', { name: 'Faltou' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Cancelar correção' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.getByRole('dialog', { name: 'Detalhes do atendimento' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Corrigir status e saldo' })).toBeVisible();
});

test('um diálogo oculto não impede a reautenticação após expiração durante salvamento', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.getByRole('button', { name: /Novo paciente/ }).click();
  await page.getByLabel('Nome completo').fill('Paciente Fictício');
  await page.getByLabel('Data de nascimento').fill('1990-01-01');
  await page.getByLabel('CPF').fill('00000000191');
  await page.getByLabel('Telefone').fill('85900000000');
  await page.getByLabel('Endereço').fill('Rua Fictícia, 100');
  await page.route('**/api/v1/patients', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({
      error: { code: 'UNAUTHENTICATED', message: 'Sessão expirada.', details: [] },
    }) }) : route.continue());
  await page.getByRole('button', { name: 'Salvar paciente' }).click();
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible();
  await page.unroute('**/api/v1/patients');
  await page.getByLabel('Nome de usuário').fill('admin-e2e');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Novo paciente' })).toBeVisible();
  await expect(page.getByLabel('Nome completo')).toHaveValue('Paciente Fictício');
});
