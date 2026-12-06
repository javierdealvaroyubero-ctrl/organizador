"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { countAuthAccounts } from "@/lib/data";
import { isOwner, OWNER_MARK } from "@/lib/supabase/config";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { SETUP_CODE_SHA256 } from "./setup-code";

/** Tras un error se devuelve también el correo, para no tener que escribirlo otra vez. */
export type LoginState = { error?: string; email?: string } | undefined;

const email = z.email("Escribe un correo válido.").max(200);

/** El código se compara por su huella (SHA-256): el código en sí no está en el proyecto. */
function sameCode(given: string) {
  const h = (v: string) => createHash("sha256").update(v.replace(/[\s-]/g, "").toUpperCase()).digest();
  const expected = process.env.SETUP_CODE ? h(process.env.SETUP_CODE) : Buffer.from(SETUP_CODE_SHA256, "hex");
  return timingSafeEqual(h(given), expected);
}

/** Entrar con correo y contraseña. */
export async function signInAction(_: LoginState, form: FormData): Promise<LoginState> {
  const r = await signIn(form);
  return r && { ...r, email: String(form.get("email") ?? "").slice(0, 200) };
}

async function signIn(form: FormData): Promise<LoginState> {
  const p = z.object({ email, password: z.string().min(1, "Escribe la contraseña.").max(200) })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!p.success) return { error: p.error.issues[0].message };
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithPassword(p.data);
  if (error) return { error: error.status === 429 ? "Demasiados intentos. Espera unos minutos y vuelve a probar." : "Correo o contraseña incorrectos." };
  if (!isOwner(data.user)) {
    await sb.auth.signOut();
    return { error: "Esta cuenta no tiene acceso a la app." };
  }
  redirect("/");
}

/**
 * Crear la cuenta la primera vez. Solo funciona si todavía no hay ninguna y con el código de activación
 * (así nadie más puede quedarse con la app aunque encuentre la dirección).
 */
export async function activateAction(_: LoginState, form: FormData): Promise<LoginState> {
  const r = await activate(form);
  return r && { ...r, email: String(form.get("email") ?? "").slice(0, 200) };
}

async function activate(form: FormData): Promise<LoginState> {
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
  const { error } = await supabaseAdmin().auth.admin.createUser({ email: p.data.email, password: p.data.password, email_confirm: true, app_metadata: OWNER_MARK });
  if (error) {
    console.error(error);
    const m = error.message.toLowerCase();
    return { error: m.includes("password") ? "Esa contraseña es demasiado débil. Prueba con otra más larga."
      : m.includes("already") ? "Ya hay una cuenta con ese correo en Supabase. Usa otro correo."
      : "No se ha podido crear la cuenta. Inténtalo de nuevo." };
  }
  const { error: e2 } = await (await supabaseServer()).auth.signInWithPassword({ email: p.data.email, password: p.data.password });
  if (e2) return { error: "Cuenta creada. Entra con tu correo y contraseña." };
  redirect("/");
}

export async function signOutAction() {
  await (await supabaseServer()).auth.signOut();
  redirect("/login");
}
