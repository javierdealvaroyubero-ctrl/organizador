import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { AI_MODELS, aiConnection, explainAiError, generateText } from "./client";

/** Cómo está conectada la IA (sin llamar a la IA). */
export function aiSetup(): { mode: "prueba" | "directo" | "gateway" | "ninguna"; text: string } {
  if (process.env.AI_FAKE_URL) return { mode: "prueba", text: "Modo de pruebas (IA simulada)." };
  if (process.env.ANTHROPIC_API_KEY) return { mode: "directo", text: "Conectada con tu clave de Anthropic (guardada en el servidor)." };
  if (process.env.VERCEL) return { mode: "gateway", text: "Conectada mediante Vercel AI Gateway, sin claves que guardar. Para que funcione hay que tener una tarjeta añadida en Vercel → AI Gateway (incluye 5 $ de uso gratis al mes)." };
  return { mode: "ninguna", text: "Sin configurar: falta una clave ANTHROPIC_API_KEY en el servidor." };
}

/** Hace una petición mínima para comprobar que la IA responde. */
export async function checkAi(userId: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const pref = (await db.select({ aiModel: schema.preferences.aiModel }).from(schema.preferences).where(eq(schema.preferences.userId, userId)))[0];
    const conn = await aiConnection(pref?.aiModel);
    const t0 = Date.now();
    await generateText(conn, { system: "Responde solo con la palabra OK.", content: "Comprobación", maxTokens: 16 });
    const label = AI_MODELS.find((m) => m.id === pref?.aiModel)?.label.split(" · ")[0] ?? "IA";
    return { ok: true, message: `La IA funciona (${label}, respuesta en ${((Date.now() - t0) / 1000).toFixed(1)} s).` };
  } catch (e) {
    return { ok: false, error: explainAiError(e) };
  }
}

export async function setAiModel(userId: string, model: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const p = z.enum(AI_MODELS.map((m) => m.id) as [string, ...string[]]).safeParse(model);
  if (!p.success) return { ok: false, error: "Modelo no válido." };
  await db.update(schema.preferences).set({ aiModel: p.data }).where(eq(schema.preferences.userId, userId));
  return { ok: true, message: "Modelo guardado." };
}
