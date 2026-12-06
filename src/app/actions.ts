"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { getUserId } from "@/lib/data";
import { loadDemoData, removeDemoData } from "@/db/demo";
import { todayISO } from "@/lib/dates";

/**
 * Las acciones validan y guardan; la pantalla se refresca desde el cliente (router.refresh()).
 * Refrescar desde la propia acción (revalidatePath + useTransition) a veces dejaba la pantalla en «Guardando…».
 */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });

const taskSchema = z.object({
  title: z.string().trim().min(1, "Escribe un título para la tarea.").max(200, "El título es demasiado largo."),
  priority: z.enum(["alta", "media", "baja"]).default("media"),
});

export async function addTask(input: { title: string; priority?: "alta" | "media" | "baja" }): Promise<ActionResult> {
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const userId = await getUserId();
  await db.insert(schema.tasks).values({ userId, ...parsed.data, dueDate: todayISO() });
  return { ok: true, message: "Tarea añadida." };
}

export async function toggleTask(id: string, done: boolean): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return fail("Tarea no válida.");
  const userId = await getUserId();
  const res = await db.update(schema.tasks).set({ done }).where(and(eq(schema.tasks.id, id), eq(schema.tasks.userId, userId))).returning({ id: schema.tasks.id });
  if (!res.length) return fail("No se ha encontrado la tarea.");
  return { ok: true };
}

const prefsSchema = z.object({
  dayStartMin: z.number().int().min(0).max(12 * 60),
  dayEndMin: z.number().int().min(18 * 60).max(28 * 60),
  slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
}).refine((p) => p.dayEndMin - p.dayStartMin >= 6 * 60, "El horario visible debe durar al menos 6 horas.");

export async function savePreferences(input: z.input<typeof prefsSchema>): Promise<ActionResult> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const userId = await getUserId();
  await db.update(schema.preferences).set(parsed.data).where(eq(schema.preferences.userId, userId));
  return { ok: true, message: "Preferencias guardadas." };
}

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color no válido.");

export async function setCategoryColor(id: string, color: string): Promise<ActionResult> {
  if (!colorSchema.safeParse(color).success || !z.uuid().safeParse(id).success) return fail("Color no válido.");
  const userId = await getUserId();
  await db.update(schema.categories).set({ color }).where(and(eq(schema.categories.id, id), eq(schema.categories.userId, userId)));
  return { ok: true };
}

export async function setSubjectColor(id: string, color: string): Promise<ActionResult> {
  if (!colorSchema.safeParse(color).success || !z.uuid().safeParse(id).success) return fail("Color no válido.");
  const userId = await getUserId();
  await db.update(schema.subjects).set({ color }).where(and(eq(schema.subjects.id, id), eq(schema.subjects.userId, userId)));
  return { ok: true };
}

export async function loadDemo(): Promise<ActionResult> {
  const userId = await getUserId();
  await loadDemoData(userId, todayISO());
  return { ok: true, message: "Datos de demostración cargados." };
}

export async function clearDemo(): Promise<ActionResult> {
  const userId = await getUserId();
  await removeDemoData(userId);
  return { ok: true, message: "Datos de demostración eliminados. Tus datos no se han tocado." };
}
