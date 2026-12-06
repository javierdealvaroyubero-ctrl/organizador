import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseAdminKey, supabaseAnonKey, supabaseUrl } from "./config";

/** Cliente de Supabase con la sesión de quien hace la petición (cookies). */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Desde una página no se pueden escribir cookies; el middleware renueva la sesión.
        }
      },
    },
  });
}

/** Cliente con permisos de administración. Solo en el servidor: la clave nunca llega al navegador. */
export function supabaseAdmin() {
  const key = supabaseAdminKey();
  if (!key) throw new Error("Falta la clave de administración de Supabase (SUPABASE_SERVICE_ROLE_KEY o SUPABASE_SECRET_KEY)");
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Usuario con la sesión iniciada, o null. */
export async function currentAuthUser() {
  const { data } = await (await supabaseServer()).auth.getUser();
  return data.user ?? null;
}
