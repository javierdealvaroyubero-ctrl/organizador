import "server-only";
import { and, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { getAllDay, getAvailability, getBacklog, getCategories, getOccurrences, getPreferences } from "@/lib/data";
import { addDays, isISODate, startOfWeek, todayISO } from "@/lib/dates";
import { explainPlan, planWeek, type PlanItem, type PlanResult } from "@/lib/planner";

/** Minuto actual en Madrid (0–1439). */
export function nowMinutes(now = new Date()): number {
  const p = new Intl.DateTimeFormat("es-ES", { hour: "numeric", minute: "numeric", hour12: false, timeZone: "Europe/Madrid" }).formatToParts(now);
  return (Number(p.find((x) => x.type === "hour")!.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")!.value);
}

export type ProposalItem = PlanItem & { categoryId: string; fromDate: string | null; fromStartMin: number | null };
export type Proposal =
  | { ok: true; result: PlanResult; items: ProposalItem[]; explanation: string; dates: string[] }
  | { ok: false; error: string };

/**
 * Propuesta de plan para una semana (no guarda nada).
 * - "pendientes": coloca lo que está en «Por planificar».
 * - "reorganizar": además vuelve a colocar las planificables de esta semana aún sin hacer (desde ahora).
 */
export async function proposePlan(
  userId: string, weekStart: string, mode: "pendientes" | "reorganizar", excludeIds: string[] = [], now = new Date(),
): Promise<Proposal> {
  if (!isISODate(weekStart)) return { ok: false, error: "Fecha no válida." };
  const mon = startOfWeek(weekStart), sun = addDays(mon, 6);
  const today = todayISO(now), nowMin = nowMinutes(now);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter((d) => d >= today);
  if (!dates.length) return { ok: false, error: "Esta semana ya ha pasado. Planifica la semana actual o una futura." };

  const [prefs, avail, cats, backlog, occ, allDay] = await Promise.all([
    getPreferences(userId), getAvailability(userId), getCategories(userId), getBacklog(userId),
    getOccurrences(userId, mon, sun), getAllDay(userId, mon, sun),
  ]);
  const trip = cats.find((c) => c.key === "viaje")?.id;
  const blocked = new Set<string>();
  for (const a of allDay.filter((x) => x.categoryId === trip)) for (let d = a.date; d <= a.endDate; d = addDays(d, 1)) blocked.add(d);

  // Planificables de la semana que se vuelven a colocar (no las hechas ni la que está en curso)
  const replan = mode === "reorganizar"
    ? (await db.select().from(schema.activities).where(and(
        eq(schema.activities.userId, userId), eq(schema.activities.kind, "planificable"), eq(schema.activities.done, false),
        eq(schema.activities.allDay, false), gte(schema.activities.date, mon), lte(schema.activities.date, sun),
      ))).filter((a) => !(a.date === today && a.startMin! <= nowMin && nowMin < a.startMin! + a.durationMin))
    : [];
  const replanIds = new Set(replan.filter((a) => !excludeIds.includes(a.id)).map((a) => a.id));

  // Lo que el usuario deja fuera del plan no se coloca (y, si ya estaba colocado, se queda donde está)
  const excluded = new Set(excludeIds);
  const items: ProposalItem[] = [...backlog, ...replan].filter((a) => !excluded.has(a.id)).map((a) => ({
    id: a.id, title: a.title, durationMin: a.durationMin, dueDate: a.dueDate, priority: a.priority,
    subjectId: a.subjectId, categoryId: a.categoryId, fromDate: a.date, fromStartMin: a.startMin,
  }));
  if (!items.length) {
    return { ok: false, error: mode === "pendientes" ? "No hay nada en «Por planificar». Añade actividades planificables primero." : "No hay actividades planificables pendientes esta semana." };
  }
  const active = occ.filter((o) => !o.cancelled && !replanIds.has(o.key));
  const plannedLoad: Record<string, number> = {};
  for (const o of active) if (o.kind === "planificable") plannedLoad[o.date] = (plannedLoad[o.date] ?? 0) + o.durationMin;

  const result = planWeek({
    dates, today, nowMin, blockedDates: [...blocked],
    busy: active.map((o) => ({ date: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    availability: avail, items, breakMin: prefs.breakMin, maxPerDay: prefs.maxPlannedMinPerDay, plannedLoad,
  });
  return { ok: true, result, items, explanation: explainPlan(result), dates };
}
