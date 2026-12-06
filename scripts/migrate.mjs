// Aplica las migraciones al publicar (antes de construir la app en Vercel).
// Prueba primero la conexión directa y, si no llega (p. ej. solo IPv6), la del pooler.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const clean = (raw) => { try { const u = new URL(raw); u.search = ""; return u.toString(); } catch { return raw; } };
const env = process.env;
const urls = [env.DATABASE_URL_MIGRATE, env.POSTGRES_URL_NON_POOLING, env.DATABASE_URL, env.POSTGRES_URL].filter(Boolean).map(clean);
if (!urls.length) {
  console.error("No hay base de datos configurada: añade Supabase al proyecto en Vercel (Storage) y vuelve a publicar.");
  process.exit(1);
}
for (const [i, url] of urls.entries()) {
  const host = new URL(url).host;
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, onnotice: () => {}, ...(/supabase\.(co|com)/.test(url) ? { ssl: "require" } : {}) });
  try {
    await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
    console.log(`Migraciones aplicadas (${host}).`);
    await sql.end();
    process.exit(0);
  } catch (e) {
    console.error(`No se han podido aplicar las migraciones con ${host}: ${e.message}`);
    await sql.end({ timeout: 1 }).catch(() => {});
    if (i === urls.length - 1) process.exit(1);
  }
}
