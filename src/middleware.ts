import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isOwner, supabaseAnonKey, supabaseUrl } from "@/lib/supabase/config";

/**
 * Protege toda la app: sin sesión iniciada solo se ve /login.
 * Renueva la sesión en cada petición (cookies). En local, sin Supabase configurado, no hace nada.
 */
export async function middleware(req: NextRequest) {
  const url = supabaseUrl, key = supabaseAnonKey;
  if (!url || !key) {
    // Publicada sin inicio de sesión: mejor no abrirla
    if (process.env.VERCEL) return new NextResponse("Falta configurar el inicio de sesión.", { status: 503 });
    return NextResponse.next();
  }
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  const isPublic = path === "/login" || path === "/api/salud";
  // Sin sesión, o con una cuenta que no es la de la dueña o el dueño: a la pantalla de entrada
  if ((!user || !isOwner(user)) && !isPublic) {
    // Navegación interna de Next (o una acción): sin redirigir, para que Next recargue la página entera
    // y esa carga sí llegue a /login. Una redirección aquí dejaba la pantalla en blanco.
    if (req.headers.has("rsc") || req.headers.has("next-action")) return new NextResponse(null, { status: 401 });
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = "";
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)"],
};
