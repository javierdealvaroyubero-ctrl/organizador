import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL!;
// Supabase: conexión cifrada y, con su pooler en modo transacción, sin sentencias preparadas.
const supabase = /supabase\.(co|com)/.test(url);

const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };
const client = globalForDb.pg ?? postgres(url, {
  max: process.env.VERCEL ? 3 : 5,
  ...(supabase ? { ssl: "require" as const, prepare: false, idle_timeout: 20 } : {}),
});
if (process.env.NODE_ENV !== "production") globalForDb.pg = client;

export const db = drizzle(client, { schema });
export { schema };

/** Cierra las conexiones (pruebas y scripts). */
export const closeDb = () => client.end();
