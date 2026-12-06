/**
 * Dirección de la base de datos. En local, DATABASE_URL. Publicada, la que pone la integración de Supabase en Vercel.
 * Se quitan los parámetros extra de la dirección (p. ej. «supa=base-pooler.x», pensado para otras librerías):
 * postgres.js los enviaría a la base de datos como ajustes y fallaría.
 */
export function cleanDbUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    u.search = "";
    return u.toString();
  } catch {
    return raw;
  }
}
export const isSupabaseUrl = (url: string) => /supabase\.(co|com)/.test(url);
export const appDbUrl = () => cleanDbUrl(process.env.DATABASE_URL || process.env.POSTGRES_URL);
