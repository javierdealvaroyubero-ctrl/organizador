"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getUserId } from "@/lib/data";

import {
  applyPlan, cancelOccurrence, createActivity, createSeries, deleteActivity, deleteSeries, editOccurrence,
  markHoliday, restoreOccurrence, setDone, updateActivity,
  type ActivityInput, type ActivityPatch, type CalResult, type OccurrenceChanges, type SeriesInput,
} from "@/server/calendar";
import { undoChange } from "@/server/changes";
import { proposePlan, type Proposal } from "@/server/planning";

/**
 * Acciones del calendario para la interfaz. Solo llaman a los servicios (que validan todo).
 * Un fallo inesperado se registra en el servidor y se explica al usuario sin detalles técnicos.
 */
async function guard<T extends { ok: boolean }>(fn: (userId: string) => Promise<T>, refresh = true): Promise<T | { ok: false; error: string }> {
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

export async function createActivityAction(input: ActivityInput): Promise<CalResult> {
  return guard((u) => createActivity(u, input));
}
export async function updateActivityAction(id: string, patch: ActivityPatch): Promise<CalResult> {
  return guard((u) => updateActivity(u, id, patch));
}
export async function deleteActivityAction(id: string): Promise<CalResult> {
  return guard((u) => deleteActivity(u, id));
}
export async function createSeriesAction(input: SeriesInput): Promise<CalResult> {
  return guard((u) => createSeries(u, input));
}
export async function editOccurrenceAction(input: { seriesId: string; originalDate: string; scope: "one" | "future"; changes: OccurrenceChanges }): Promise<CalResult> {
  if (input.scope !== "one" && input.scope !== "future") return { ok: false, error: "Elige si el cambio es solo para este día o también para los siguientes." };
  return guard((u) => editOccurrence(u, input));
}
export async function cancelOccurrenceAction(seriesId: string, originalDate: string, reason?: string): Promise<CalResult> {
  return guard((u) => cancelOccurrence(u, seriesId, originalDate, reason ?? null));
}
export async function restoreOccurrenceAction(seriesId: string, originalDate: string): Promise<CalResult> {
  return guard((u) => restoreOccurrence(u, seriesId, originalDate));
}
export async function deleteSeriesAction(seriesId: string, fromDate: string | null): Promise<CalResult> {
  return guard((u) => deleteSeries(u, seriesId, fromDate));
}
export async function markHolidayAction(date: string, name?: string): Promise<CalResult> {
  return guard((u) => markHoliday(u, date, name ?? null));
}
export async function setDoneAction(key: string, done: boolean): Promise<CalResult> {
  if (typeof key !== "string" || key.length > 100) return { ok: false, error: "Actividad no válida." };
  return guard((u) => setDone(u, key, !!done));
}
export async function proposePlanAction(weekStart: string, mode: "pendientes" | "reorganizar", excludeIds: string[] = []): Promise<Proposal> {
  const ids = z.array(z.uuid()).max(500).safeParse(excludeIds);
  if (!ids.success) return { ok: false, error: "Datos no válidos." };
  return guard((u) => proposePlan(u, weekStart, mode === "reorganizar" ? "reorganizar" : "pendientes", ids.data), false);
}
export async function applyPlanAction(placements: { activityId: string; date: string; startMin: number; durationMin?: number }[]): Promise<CalResult> {
  return guard((u) => applyPlan(u, placements));
}
export async function undoAction(changeId: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(changeId).success) return { ok: false, error: "Cambio no válido." };
  return guard(async (u) => {
    const r = await undoChange(u, changeId);
    return r.ok ? { ok: true as const, message: `Deshecho: ${r.summary}` } : r;
  });
}
