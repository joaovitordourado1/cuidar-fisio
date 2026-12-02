import { defineConfig } from '@playwright/test';

const apiPort = process.env.CUIDAR_E2E_API_PORT;
const webPort = process.env.CUIDAR_E2E_WEB_PORT;
if (!apiPort || !webPort || !process.env.DATABASE_URL) {
  throw new Error('Use ./scripts/test-e2e para iniciar serviços e banco isolados.');
}
const webOrigin = `http://127.0.0.1:${webPort}`;
const apiOrigin = `http://127.0.0.1:${apiPort}`;

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: { baseURL: webOrigin, browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run start --prefix ../backend',
      url: `${apiOrigin}/api/v1/health`,
      env: { PORT: apiPort, FRONTEND_ORIGIN: webOrigin },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm run dev -- --hostname 127.0.0.1 -p ${webPort}`,
      url: webOrigin,
      env: { NEXT_PUBLIC_API_URL: `${apiOrigin}/api/v1` },
      reuseExistingServer: false,
      timeout: 90_000,
    },
  ],
});
