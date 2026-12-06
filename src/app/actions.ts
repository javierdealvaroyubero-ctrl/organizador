"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { getUserId } from "@/lib/data";
import { loadDemoData, removeDemoData } from "@/db/demo";
import { isISODate, todayISO } from "@/lib/dates";

/**
 * Las acciones validan, guardan y devuelven la pantalla actualizada (revalidatePath).
 * En el cliente no se usa useTransition: con él la pantalla a veces se quedaba en «Guardando…».
 */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });

/** Éxito: la respuesta lleva ya la pantalla actualizada (ver useSettle en el cliente). */
function success(message?: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

const taskSchema = z.object({
  title: z.string().trim().min(1, "Escribe un título para la tarea.").max(200, "El título es demasiado largo."),
  priority: z.enum(["alta", "media", "baja"]).default("media"),
  dueDate: z.string().refine(isISODate, "Fecha no válida.").optional(),
  activityId: z.uuid().optional(),
});

/** Añade una tarea. Puede ir ligada a una actividad del calendario (se ve en los dos sitios). */
export async function addTask(input: z.input<typeof taskSchema>): Promise<ActionResult> {
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const userId = await getUserId();
  const { activityId, dueDate, ...rest } = parsed.data;
  let due = dueDate ?? todayISO();
  if (activityId) {
    const [a] = await db.select({ date: schema.activities.date }).from(schema.activities).where(and(eq(schema.activities.id, activityId), eq(schema.activities.userId, userId)));
    if (!a) return fail("No se ha encontrado la actividad.");
    due = dueDate ?? a.date ?? due;
  }
  await db.insert(schema.tasks).values({ userId, ...rest, dueDate: due, activityId: activityId ?? null });
  return success("Tarea añadida.");
}

export async function toggleTask(id: string, done: boolean): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return fail("Tarea no válida.");
  const userId = await getUserId();
  const res = await db.update(schema.tasks).set({ done }).where(and(eq(schema.tasks.id, id), eq(schema.tasks.userId, userId))).returning({ id: schema.tasks.id });
  if (!res.length) return fail("No se ha encontrado la tarea.");
  return success();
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
  return success("Preferencias guardadas.");
}

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color no válido.");

export async function setCategoryColor(id: string, color: string): Promise<ActionResult> {
  if (!colorSchema.safeParse(color).success || !z.uuid().safeParse(id).success) return fail("Color no válido.");
  const userId = await getUserId();
  await db.update(schema.categories).set({ color }).where(and(eq(schema.categories.id, id), eq(schema.categories.userId, userId)));
  return success();
}

export async function setSubjectColor(id: string, color: string): Promise<ActionResult> {
  if (!colorSchema.safeParse(color).success || !z.uuid().safeParse(id).success) return fail("Color no válido.");
  const userId = await getUserId();
  await db.update(schema.subjects).set({ color }).where(and(eq(schema.subjects.id, id), eq(schema.subjects.userId, userId)));
  return success();
}

export async function loadDemo(): Promise<ActionResult> {
  const userId = await getUserId();
  await loadDemoData(userId, todayISO());
  return success("Datos de demostración cargados.");
}

export async function clearDemo(): Promise<ActionResult> {
  const userId = await getUserId();
  await removeDemoData(userId);
  return success("Datos de demostración eliminados. Tus datos no se han tocado.");
}

const windowSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startMin: z.number().int().min(0).max(27 * 60),
  endMin: z.number().int().min(15).max(28 * 60),
}).refine((w) => w.endMin > w.startMin, "Cada franja debe terminar después de empezar.");

const planningSchema = z.object({
  windows: z.array(windowSchema).max(50),
  breakMin: z.number().int().min(0).max(60),
  maxPlannedMinPerDay: z.number().int().min(30).max(12 * 60),
}).refine((p) => {
  for (let d = 0; d < 7; d++) {
    const ws = p.windows.filter((w) => w.weekday === d).sort((a, b) => a.startMin - b.startMin);
    for (let i = 1; i < ws.length; i++) if (ws[i].startMin < ws[i - 1].endMin) return false;
  }
  return true;
}, "Hay franjas que se solapan el mismo día.");

/** Guarda la disponibilidad para el planificador, el descanso entre actividades y el máximo diario. */
export async function savePlanning(input: z.input<typeof planningSchema>): Promise<ActionResult> {
  const parsed = planningSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const userId = await getUserId();
  const { windows, ...prefs } = parsed.data;
  await db.transaction(async (tx) => {
    await tx.delete(schema.availability).where(eq(schema.availability.userId, userId));
    if (windows.length) await tx.insert(schema.availability).values(windows.map((w) => ({ ...w, userId })));
    await tx.update(schema.preferences).set(prefs).where(eq(schema.preferences.userId, userId));
  });
  return success("Planificación guardada.");
}
