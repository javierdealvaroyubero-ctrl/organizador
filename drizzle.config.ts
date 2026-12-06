import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Publicada: las migraciones usan la conexión directa (DATABASE_URL_MIGRATE); la app, la del pooler.
  dbCredentials: { url: process.env.DATABASE_URL_MIGRATE ?? process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING! },
});
