import { sql } from "drizzle-orm";
import { db } from "@/db";
import { authEnabled } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/** Comprobación de que la app y la base de datos responden. No devuelve datos. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, inicioDeSesion: authEnabled() });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
