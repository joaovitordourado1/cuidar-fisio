import { test, expect, type Page } from '@playwright/test';

async function openPatient(page: Page, connected: boolean) {
  await page.goto('/');
  if (connected) {
    await page.getByLabel('Nome de usuário').fill('admin-e2e');
    await page.getByLabel('Senha', { exact: true }).fill('SenhaE2EFicticia123!');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  } else {
    await page.getByRole('button', { name: /Entrar na demonstração/ }).click();
  }
  await page.getByRole('button', { name: /Pacientes/ }).click();
  await page.locator('.list-row').filter({ hasText: connected ? 'Paciente E2E Fictício' : 'Paciente Exemplo' }).getByRole('button', { name: 'Ver ficha →' }).click();
}

for (const connected of [true, false]) {
  test(`${connected ? 'conectado' : 'demonstração'}: valida quantidades e exibe todos os pacotes`, async ({ page }) => {
    await openPatient(page, connected);
    const add = async (total: string, coverage: string) => {
      await page.getByRole('button', { name: 'Novo pacote' }).click();
      await page.getByLabel('Modalidade de cobertura').selectOption(coverage);
      await page.getByLabel('Total de sessões').fill(total);
      await page.getByRole('dialog').getByRole('button', { name: 'Criar pacote' }).click();
    };
    await add('201', 'PRIVATE');
    await expect(page.getByText('Informe uma quantidade inteira de sessões entre 1 e 200.')).toBeVisible();
    await page.getByLabel('Total de sessões').fill('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Criar pacote' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await add('5', 'HEALTH_PLAN');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/Pacote \d+ · Particular/)).toBeVisible();
    await expect(page.getByText(/Pacote \d+ · Convênio/).first()).toBeVisible();
    await expect(page.getByText('5 sessões restantes')).toBeVisible();
    await expect(page.getByText('2 sessões restantes')).toBeVisible();
    if (connected) {
      await page.getByRole('button', { name: 'Restaurar dados' }).click();
      await expect(page.getByText('5 sessões restantes')).toBeVisible();
      await expect(page.getByText('2 sessões restantes')).toBeVisible();
    }
  });
}
