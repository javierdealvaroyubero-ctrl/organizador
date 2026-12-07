import { defineConfig, devices } from "@playwright/test";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://organizador:organizador@localhost:5432/organizador_test";
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  // Con el servidor de producción cargado, alguna navegación tarda algo más de 5 s.
  expect: { timeout: 10_000 },
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off", locale: "es-ES", timezoneId: "Europe/Madrid" },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "movil", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      // IA falsa (las pruebas no gastan nada ni dependen de internet)
      command: "node e2e/fake-ai.mjs",
      url: "http://localhost:3199/salud",
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
      timeout: 20_000,
    },
    {
      command: `pnpm build && pnpm start -p ${PORT}`,
      // Página sin base de datos: el servidor arranca antes de que global-setup reinicie la BD de pruebas.
      url: `http://localhost:${PORT}/manifest.webmanifest`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { DATABASE_URL: TEST_DB, AI_FAKE_URL: "http://localhost:3199", UPLOAD_DIR: ".data/materiales-pruebas" },
    },
  ],
});
