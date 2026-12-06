import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { waitUntil } from "@vercel/functions";
import * as schema from "./schema";

import { appDbUrl, isSupabaseUrl } from "./url";

const url = appDbUrl() ?? "";
// Supabase: conexión cifrada y, con su pooler en modo transacción (Supavisor), sin sentencias preparadas
// y una sola consulta a la vez por conexión: con varias seguidas en la misma conexión («pipelining»),
// el pooler deja de responder y la página se queda en «Cargando…» (comprobado con la base de datos publicada).
const supabase = isSupabaseUrl(url);
const onVercel = !!process.env.VERCEL_REGION; // solo en las funciones publicadas (no al construir ni en local)
const IDLE_S = 5;

const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };
const client = globalForDb.pg ?? postgres(url, {
  max: onVercel ? 3 : 5,
  connect_timeout: 15,
  ...(supabase ? { ssl: "require" as const, prepare: false, max_pipeline: 1 } : {}),
  // Publicada: las conexiones sin uso se cierran a los pocos segundos (ver keepAliveUntilIdle)
  ...(onVercel ? { idle_timeout: IDLE_S, max_lifetime: 10 * 60 } : supabase ? { idle_timeout: 20 } : {}),
});
if (process.env.NODE_ENV !== "production") globalForDb.pg = client;

/**
 * Vercel congela la función en cuanto responde. Una conexión que se queda abierta mientras está congelada
 * puede morir sin aviso, y la siguiente visita se quedaba colgada esperándola («Cargando…» para siempre).
 * Tras cada consulta, la función sigue viva lo justo para que las conexiones sin uso se cierren antes de congelarse.
 * Es lo mismo que hace `attachDatabasePool` de @vercel/functions con otras librerías de bases de datos.
 */
let pending: { timer: ReturnType<typeof setTimeout>; resolve: () => void } | null = null;
function keepAliveUntilIdle() {
  if (!onVercel) return;
  if (pending) { clearTimeout(pending.timer); pending.resolve(); }
  waitUntil(new Promise<void>((resolve) => {
    const timer = setTimeout(() => { pending = null; resolve(); }, (IDLE_S + 3) * 1000);
    pending = { timer, resolve };
  }));
}

export const db = drizzle(client, { schema, logger: { logQuery: keepAliveUntilIdle } });
export { schema };

/** Cierra las conexiones (pruebas y scripts). */
export const closeDb = () => client.end();
