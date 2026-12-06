/**
 * Inicio de sesión con Supabase Auth.
 * - En local y en las pruebas no se configura: la app funciona con un único usuario sin contraseña.
 * - En Vercel es obligatorio: sin estas variables la app no se abre (ver middleware).
 */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const authEnabled = () => !!supabaseUrl && !!supabaseAnonKey;
