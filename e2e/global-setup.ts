import { execSync } from "node:child_process";
import postgres from "postgres";

/** Deja la base de datos de pruebas vacía y con las migraciones aplicadas. */
export default async function globalSetup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://organizador:organizador@localhost:5432/organizador_test";
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`CREATE SCHEMA public`;
  await sql.end();
  execSync("pnpm exec drizzle-kit migrate", { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
}
