import type { User } from "@supabase/supabase-js";

/**
 * Inicio de sesión con Supabase Auth.
 * - En local y en las pruebas no se configura: la app funciona con un único usuario sin contraseña.
 * - En Vercel es obligatorio: sin estas variables la app no se abre (ver middleware).
 * Acepta los nombres que pone la integración de Supabase en Vercel (antiguos y nuevos).
 */
// Escritas una a una (process.env.NOMBRE): así Next.js las pasa también al middleware.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "";
export const supabaseAdminKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";
export const authEnabled = () => !!supabaseUrl && !!supabaseAnonKey;

/**
 * La app es de una sola persona. Su cuenta lleva esta marca, que solo se puede poner desde el servidor
 * al crearla con el código de activación. Una cuenta creada de otra forma no tiene acceso.
 */
export const OWNER_MARK = { organizador: "owner" } as const;
export const isOwner = (user: Pick<User, "app_metadata"> | null | undefined) => user?.app_metadata?.organizador === "owner";
