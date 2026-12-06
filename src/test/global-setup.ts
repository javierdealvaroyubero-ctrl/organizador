import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Base de datos de pruebas unitarias: se vacía y se migra antes de cada ejecución. */
export default async function setup() {
  const url = process.env.UNIT_DATABASE_URL ?? "postgres://organizador:organizador@localhost:5432/organizador_unit";
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`CREATE SCHEMA public`;
  await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
  await sql.end();
}
