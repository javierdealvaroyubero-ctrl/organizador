import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getUserId } from "@/lib/data";

/**
 * Envoltorio de las acciones: usuario actual, pantalla actualizada tras un cambio y
 * fallos inesperados explicados sin detalles técnicos (el detalle queda en el registro del servidor).
 */
export async function guard<T extends { ok: boolean }>(fn: (userId: string) => Promise<T>, refresh = true): Promise<T | { ok: false; error: string }> {
  try {
    const r = await fn(await getUserId());
    // La respuesta de la acción lleva ya la pantalla actualizada (más fiable que pedirla aparte desde el cliente).
    if (r.ok && refresh) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    unstable_rethrow(e); // p. ej. la redirección a /login si la sesión ha caducado
    console.error(e);
    return { ok: false, error: "No se ha podido guardar. Inténtalo de nuevo." };
  }
}
