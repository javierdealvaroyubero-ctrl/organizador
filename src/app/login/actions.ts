"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { countAuthAccounts } from "@/lib/data";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export type LoginState = { error?: string } | undefined;

const email = z.email("Escribe un correo válido.").max(200);

function sameCode(given: string) {
  const expected = process.env.SETUP_CODE ?? "";
  if (!expected) return false;
  const h = (v: string) => createHash("sha256").update(v.trim().toUpperCase()).digest();
  return timingSafeEqual(h(given), h(expected));
}

/** Entrar con correo y contraseña. */
export async function signInAction(_: LoginState, form: FormData): Promise<LoginState> {
  const p = z.object({ email, password: z.string().min(1, "Escribe la contraseña.").max(200) })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!p.success) return { error: p.error.issues[0].message };
  const { error } = await (await supabaseServer()).auth.signInWithPassword(p.data);
  if (error) return { error: error.status === 429 ? "Demasiados intentos. Espera unos minutos y vuelve a probar." : "Correo o contraseña incorrectos." };
  redirect("/");
}

/**
 * Crear la cuenta la primera vez. Solo funciona si todavía no hay ninguna y con el código de activación
 * (así nadie más puede quedarse con la app aunque encuentre la dirección).
 */
export async function activateAction(_: LoginState, form: FormData): Promise<LoginState> {
  const p = z.object({
    email,
    password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").max(72, "La contraseña es demasiado larga."),
    repeat: z.string(),
    code: z.string().min(1, "Escribe el código de activación."),
  }).refine((v) => v.password === v.repeat, { message: "Las dos contraseñas no coinciden.", path: ["repeat"] })
    .safeParse({ email: form.get("email"), password: form.get("password"), repeat: form.get("repeat"), code: form.get("code") });
  if (!p.success) return { error: p.error.issues[0].message };
  if (!sameCode(p.data.code)) return { error: "El código de activación no es correcto." };
  if ((await countAuthAccounts()) > 0) return { error: "La cuenta ya está creada. Entra con tu correo y contraseña." };
  const { error } = await supabaseAdmin().auth.admin.createUser({ email: p.data.email, password: p.data.password, email_confirm: true });
  if (error) {
    console.error(error);
    return { error: error.message.toLowerCase().includes("password") ? "Esa contraseña es demasiado débil. Prueba con otra más larga." : "No se ha podido crear la cuenta. Inténtalo de nuevo." };
  }
  const { error: e2 } = await (await supabaseServer()).auth.signInWithPassword({ email: p.data.email, password: p.data.password });
  if (e2) return { error: "Cuenta creada. Entra con tu correo y contraseña." };
  redirect("/");
}

export async function signOutAction() {
  await (await supabaseServer()).auth.signOut();
  redirect("/login");
}
