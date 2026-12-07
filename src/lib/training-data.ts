import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, startOfWeek } from "./dates";
import { getOccurrences } from "./data";
import { bestSet, estimate1RM, muscleRecovery, num, volume, weekStreak } from "./training";

/** Lecturas de Entrenamientos para las pantallas (y para el progreso de los objetivos). */

const { sports, exercises, routines, routineExercises, workoutSessions, sessionSets, recurringSeries, activities, categories, trainingPlans } = schema;

export type SportRow = typeof sports.$inferSelect;
export type ExerciseRow = { id: string; name: string; muscleGroup: string; equipment: string | null; notes: string | null; targetKg: number | null; targetReps: number | null };
export type RoutineItem = { id: string; exerciseId: string; exercise: string; muscleGroup: string; sets: number; repsMin: number; repsMax: number; weightKg: number | null; restSec: number; notes: string | null };
export type RoutineRow = { id: string; sportId: string; name: string; notes: string | null; items: RoutineItem[]; schedule: { seriesId: string; weekdays: number[]; startMin: number; durationMin: number }[] };
export type SessionSet = { exerciseId: string; exercise: string; muscleGroup: string; idx: number; reps: number; weightKg: number | null; restSec: number | null };
export type SessionRow = {
  id: string; sportId: string; sport: string; color: string; routineId: string | null; routine: string | null; date: string; startMin: number | null;
  durationMin: number; effort: number | null; notes: string | null; metrics: Record<string, number>; occurrenceKey: string | null; sets: SessionSet[];
};

export async function getSports(userId: string) {
  return db.select().from(sports).where(eq(sports.userId, userId)).orderBy(asc(sports.createdAt));
}

export async function getExercises(userId: string): Promise<ExerciseRow[]> {
  const rows = await db.select().from(exercises).where(eq(exercises.userId, userId)).orderBy(asc(exercises.muscleGroup), asc(exercises.name));
  return rows.map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment, notes: e.notes, targetKg: num(e.targetKg), targetReps: e.targetReps }));
}

export async function getRoutines(userId: string): Promise<RoutineRow[]> {
  const rs = await db.select().from(routines).where(eq(routines.userId, userId)).orderBy(asc(routines.sortOrder), asc(routines.createdAt));
  if (!rs.length) return [];
  const ids = rs.map((r) => r.id);
  const [items, series] = await Promise.all([
    db.select({ ri: routineExercises, ex: { name: exercises.name, muscleGroup: exercises.muscleGroup } }).from(routineExercises)
      .innerJoin(exercises, eq(routineExercises.exerciseId, exercises.id)).where(inArray(routineExercises.routineId, ids)).orderBy(asc(routineExercises.sortOrder)),
    db.select().from(recurringSeries).where(and(eq(recurringSeries.userId, userId), inArray(recurringSeries.routineId, ids))),
  ]);
  return rs.map((r) => ({
    id: r.id, sportId: r.sportId, name: r.name, notes: r.notes,
    items: items.filter((i) => i.ri.routineId === r.id).map(({ ri, ex }) => ({
      id: ri.id, exerciseId: ri.exerciseId, exercise: ex.name, muscleGroup: ex.muscleGroup, sets: ri.sets, repsMin: ri.repsMin, repsMax: ri.repsMax,
      weightKg: num(ri.weightKg), restSec: ri.restSec, notes: ri.notes,
    })),
    schedule: series.filter((s) => s.routineId === r.id && (!s.endsOn || s.endsOn >= s.startsOn))
      .map((s) => ({ seriesId: s.id, weekdays: s.weekdays, startMin: s.startMin, durationMin: s.durationMin })),
  }));
}

export async function getSessions(userId: string, opts: { from?: string; to?: string; sportId?: string; limit?: number; ids?: string[] } = {}): Promise<SessionRow[]> {
  const conds = [eq(workoutSessions.userId, userId)];
  if (opts.from) conds.push(gte(workoutSessions.date, opts.from));
  if (opts.to) conds.push(lte(workoutSessions.date, opts.to));
  if (opts.sportId) conds.push(eq(workoutSessions.sportId, opts.sportId));
  if (opts.ids) conds.push(inArray(workoutSessions.id, opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]));
  const rows = await db.select({ s: workoutSessions, sport: sports.name, color: sports.color, routine: routines.name }).from(workoutSessions)
    .innerJoin(sports, eq(workoutSessions.sportId, sports.id)).leftJoin(routines, eq(workoutSessions.routineId, routines.id))
    .where(and(...conds)).orderBy(desc(workoutSessions.date), desc(workoutSessions.createdAt)).limit(opts.limit ?? 500);
  if (!rows.length) return [];
  const sets = await db.select({ x: sessionSets, ex: { name: exercises.name, muscleGroup: exercises.muscleGroup } }).from(sessionSets)
    .innerJoin(exercises, eq(sessionSets.exerciseId, exercises.id)).where(inArray(sessionSets.sessionId, rows.map((r) => r.s.id))).orderBy(asc(sessionSets.idx));
  return rows.map(({ s, sport, color, routine }) => ({
    id: s.id, sportId: s.sportId, sport, color, routineId: s.routineId, routine, date: s.date, startMin: s.startMin, durationMin: s.durationMin,
    effort: s.effort, notes: s.notes, metrics: (s.metrics ?? {}) as Record<string, number>, occurrenceKey: s.occurrenceKey,
    sets: sets.filter((x) => x.x.sessionId === s.id).map(({ x, ex }) => ({ exerciseId: x.exerciseId, exercise: ex.name, muscleGroup: ex.muscleGroup, idx: x.idx, reps: x.reps, weightKg: num(x.weightKg), restSec: x.restSec })),
  }));
}

export type ExercisePoint = { date: string; bestKg: number | null; bestReps: number; e1rm: number | null; volume: number; sets: number };
export type ExerciseStats = { exerciseId: string; name: string; muscleGroup: string; targetKg: number | null; targetReps: number | null; points: ExercisePoint[]; best: { kg: number | null; reps: number; e1rm: number | null; date: string } | null };

/** Progreso de cada ejercicio: mejor serie, marca estimada y volumen por día. */
export async function getExerciseStats(userId: string): Promise<ExerciseStats[]> {
  const rows = await db.select({ date: workoutSessions.date, exerciseId: sessionSets.exerciseId, reps: sessionSets.reps, weightKg: sessionSets.weightKg })
    .from(sessionSets).innerJoin(workoutSessions, eq(sessionSets.sessionId, workoutSessions.id))
    .where(eq(workoutSessions.userId, userId)).orderBy(asc(workoutSessions.date));
  if (!rows.length) return [];
  const ex = await db.select().from(exercises).where(and(eq(exercises.userId, userId), inArray(exercises.id, [...new Set(rows.map((r) => r.exerciseId))])));
  return ex.map((e) => {
    const mine = rows.filter((r) => r.exerciseId === e.id && r.reps > 0).map((r) => ({ date: r.date, reps: r.reps, weightKg: num(r.weightKg) }));
    const byDate = new Map<string, typeof mine>();
    for (const r of mine) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
    const points: ExercisePoint[] = [...byDate.entries()].map(([date, sets]) => {
      const b = bestSet(sets)!;
      return { date, bestKg: b.weightKg, bestReps: b.reps, e1rm: b.weightKg ? estimate1RM(b.weightKg, b.reps) : null, volume: volume(sets), sets: sets.length };
    });
    const top = bestSet(mine);
    const topDate = top ? mine.find((m) => m === top)!.date : "";
    return {
      exerciseId: e.id, name: e.name, muscleGroup: e.muscleGroup, targetKg: num(e.targetKg), targetReps: e.targetReps, points,
      best: top ? { kg: top.weightKg, reps: top.reps, e1rm: top.weightKg ? estimate1RM(top.weightKg, top.reps) : null, date: topDate } : null,
    };
  }).filter((s) => s.points.length).sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name));
}

/** Último día en que se entrenó cada grupo muscular (series de gimnasio). */
export async function getLastByGroup(userId: string, since: string) {
  const rows = await db.select({ group: exercises.muscleGroup, date: workoutSessions.date }).from(sessionSets)
    .innerJoin(workoutSessions, eq(sessionSets.sessionId, workoutSessions.id)).innerJoin(exercises, eq(sessionSets.exerciseId, exercises.id))
    .where(and(eq(workoutSessions.userId, userId), gte(workoutSessions.date, since)));
  const m = new Map<string, string>();
  for (const r of rows) if (!m.has(r.group) || m.get(r.group)! < r.date) m.set(r.group, r.date);
  return m;
}

export type PlannedTraining = { key: string; date: string; startMin: number; durationMin: number; title: string; done: boolean; sportId: string | null; routineId: string | null; logged: string | null };

/** Entrenamientos del calendario (categoría Entreno) entre dos fechas, con su deporte y si ya se registraron. */
export async function getPlannedTraining(userId: string, from: string, to: string): Promise<PlannedTraining[]> {
  const [cat] = await db.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "entreno")));
  if (!cat) return [];
  const occ = (await getOccurrences(userId, from, to)).filter((o) => o.categoryId === cat.id && !o.cancelled);
  if (!occ.length) return [];
  const sIds = [...new Set(occ.map((o) => o.seriesId).filter((x): x is string => !!x))];
  const aIds = occ.filter((o) => o.source === "activity").map((o) => o.key);
  const [ser, acts, logged] = await Promise.all([
    sIds.length ? db.select({ id: recurringSeries.id, sportId: recurringSeries.sportId, routineId: recurringSeries.routineId }).from(recurringSeries).where(inArray(recurringSeries.id, sIds)) : [],
    aIds.length ? db.select({ id: activities.id, sportId: activities.sportId, routineId: activities.routineId }).from(activities).where(inArray(activities.id, aIds)) : [],
    db.select({ id: workoutSessions.id, key: workoutSessions.occurrenceKey }).from(workoutSessions).where(and(eq(workoutSessions.userId, userId), gte(workoutSessions.date, addDays(from, -7)))),
  ]);
  const link = new Map([...ser, ...acts].map((x) => [x.id, x]));
  const loggedBy = new Map(logged.filter((l) => l.key).map((l) => [l.key!, l.id]));
  return occ.map((o) => {
    const l = link.get(o.source === "series" ? o.seriesId! : o.key);
    return { key: o.key, date: o.date, startMin: o.startMin, durationMin: o.durationMin, title: o.title, done: o.done, sportId: l?.sportId ?? null, routineId: l?.routineId ?? null, logged: loggedBy.get(o.key) ?? null };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
}

/** Datos para registrar un entrenamiento desde una actividad del calendario. */
export async function resolveOccurrence(userId: string, key: string, aroundDate: string) {
  const list = await getPlannedTraining(userId, addDays(aroundDate, -8), addDays(aroundDate, 8));
  const hit = list.find((o) => o.key === key);
  if (hit) return hit;
  // También vale una actividad de otra categoría (p. ej. «Partido» en Personal).
  const occ = (await getOccurrences(userId, addDays(aroundDate, -8), addDays(aroundDate, 8))).find((o) => o.key === key);
  return occ ? { key: occ.key, date: occ.date, startMin: occ.startMin, durationMin: occ.durationMin, title: occ.title, done: occ.done, sportId: null, routineId: null, logged: null } : null;
}

/** Sesiones registradas sin actividad en el calendario (para que cuenten en los objetivos de Entreno). */
export async function getLooseSessions(userId: string, from: string, to: string) {
  const [cat] = await db.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "entreno")));
  if (!cat) return [];
  const rows = await db.select({ date: workoutSessions.date, durationMin: workoutSessions.durationMin }).from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), isNull(workoutSessions.occurrenceKey), gte(workoutSessions.date, from), lte(workoutSessions.date, to)));
  return rows.map((r) => ({ date: r.date, durationMin: r.durationMin, categoryId: cat.id }));
}

export async function getTrainingPlans(userId: string, limit = 20) {
  return db.select().from(trainingPlans).where(eq(trainingPlans.userId, userId)).orderBy(desc(trainingPlans.createdAt)).limit(limit);
}

/** Resumen de la semana: sesiones, minutos, racha, recuperación y lo que queda por hacer. */
export async function getTrainingOverview(userId: string, today: string) {
  const monday = startOfWeek(today);
  const sunday = addDays(monday, 6);
  const [week, recent, planned, lastByGroup] = await Promise.all([
    getSessions(userId, { from: monday, to: sunday }),
    db.select({ date: workoutSessions.date }).from(workoutSessions).where(and(eq(workoutSessions.userId, userId), gte(workoutSessions.date, addDays(monday, -7 * 52)))),
    getPlannedTraining(userId, monday, sunday),
    getLastByGroup(userId, addDays(today, -30)),
  ]);
  const prevWeek = await db.select({ d: workoutSessions.durationMin }).from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), gte(workoutSessions.date, addDays(monday, -7)), lte(workoutSessions.date, addDays(monday, -1))));
  return {
    monday, sunday, week, planned,
    minutes: week.reduce((a, s) => a + s.durationMin, 0),
    prevMinutes: prevWeek.reduce((a, s) => a + s.d, 0),
    streak: weekStreak(recent.map((r) => r.date), monday),
    recovery: muscleRecovery(lastByGroup, today),
  };
}
