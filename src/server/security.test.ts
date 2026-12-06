import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { closeDb, db } from "@/db";

afterAll(async () => { await closeDb(); });

describe("seguridad de la base de datos", () => {
  // En Supabase, una tabla sin RLS se podría leer con la clave pública del navegador.
  it("todas las tablas tienen RLS activado (las nuevas también deben activarlo en su migración)", async () => {
    const rows = await db.execute<{ relname: string; relrowsecurity: boolean }>(sql`
      select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`);
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });
});
