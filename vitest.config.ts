import { defineConfig } from "vitest/config";
import path from "node:path";

const UNIT_DB = process.env.UNIT_DATABASE_URL ?? "postgres://organizador:organizador@localhost:5432/organizador_unit";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // 'server-only' solo tiene sentido dentro de Next; en las pruebas se sustituye por un módulo vacío.
      "server-only": path.resolve(__dirname, "src/test/server-only.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    env: { DATABASE_URL: UNIT_DB },
    globalSetup: ["src/test/global-setup.ts"],
    // Las pruebas de servicios comparten una base de datos: un archivo cada vez.
    fileParallelism: false,
  },
});
