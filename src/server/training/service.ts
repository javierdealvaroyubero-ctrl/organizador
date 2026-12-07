import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { addDays, formatMinutes, isISODate, longDate } from "@/lib/dates";
import { seriesOccursOn } from "@/lib/occurrences";
import { EXERCISE_LIBRARY, fmt, MUSCLE_GROUPS, newRecords, num } from "@/lib/training";
import { run, UserError, type CalResult } from "../calendar";
import type { Recorder, Tx } from "../changes";

/**
 * Servicios de Entrenamientos: deportes con su perfil, ejercicios, rutinas, horario en el calendario
 * y sesiones registradas. Todo pasa por aquí (también el asistente): validación, propiedad y «deshacer».
 */

const { sports, exercises, routines, routineExercises, workoutSessions, sessionSets, recurringSeries, activities, seriesCompletions, categories } = schema;
const fail = (error: string): CalResult => ({ ok: false, error });
const okMsg = (message: string, id?: string): CalResult => ({ ok: true, message, changeId: null, id, conflicts: [] });
const isoDate = z.string().refine(isISODate, "Fecha no válida.");
const optText = (max: number) => z.string().trim().max(max, "El texto es demasiado largo.").nullable().default(null).transform((v) => v || null);
const uuid = (msg: string) => z.uuid(msg);
const kg = z.number().min(0, "El peso no puede ser negativo.").max(1000, "Peso no válido.").nullable();

// ---------- Propiedad ----------
export async function ownSport(tx: Tx | typeof db, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Deporte no válido.");
  const [s] = await tx.select().from(sports).where(and(eq(sports.id, id), eq(sports.userId, userId)));
  if (!s) throw new UserError("No se ha encontrado el deporte.");
  return s;
}
async function ownRoutine(tx: Tx | typeof db, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Rutina no válida.");
  const [r] = await tx.select().from(routines).where(and(eq(routines.id, id), eq(routines.userId, userId)));
  if (!r) throw new UserError("No se ha encontrado la rutina.");
  return r;
}
async function ownExercise(tx: Tx | typeof db, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Ejercicio no válido.");
  const [e] = await tx.select().from(exercises).where(and(eq(exercises.id, id), eq(exercises.userId, userId)));
  if (!e) throw new UserError("No se ha encontrado el ejercicio.");
  return e;
}
async function ownExercises(tx: Tx, userId: string, ids: string[]) {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map<string, typeof exercises.$inferSelect>();
  const rows = await tx.select().from(exercises).where(and(eq(exercises.userId, userId), inArray(exercises.id, uniq)));
  if (rows.length !== uniq.length) throw new UserError("Algún ejercicio no es válido.");
  return new Map(rows.map((r) => [r.id, r]));
}
export async function trainingCategory(tx: Tx | typeof db, userId: string) {
  const [c] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "entreno")));
  if (!c) throw new UserError("Falta la categoría «Entreno». Recarga la página.");
  return c.id;
}

// ---------- Deportes ----------
const metricSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,40}$/, "Métrica no válida."),
  label: z.string().trim().min(1, "Pon nombre a la métrica.").max(40),
  unit: z.string().trim().max(15).default(""),
});
export const sportInput = z.object({
  name: z.string().trim().min(1, "Escribe el nombre del deporte.").max(80, "El nombre es demasiado largo."),
  kind: z.enum(["gimnasio", "otro"]).default("otro"),
  level: z.enum(["principiante", "intermedio", "avanzado", "competicion"]).default("principiante"),
  goal: optText(500), experience: optText(500), preferences: optText(500), limitations: optText(500),
  daysPerWeek: z.number().int().min(0).max(14, "Como mucho 14 días.").nullable().default(null),
  minutesPerSession: z.number().int().min(5, "Mínimo 5 minutos.").max(600, "Como mucho 10 horas.").nullable().default(null),
  metrics: z.array(metricSchema).max(10, "Como mucho 10 métricas.").default([])
    .refine((m) => new Set(m.map((x) => x.key)).size === m.length, "Hay dos métricas con el mismo nombre."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color no válido.").default("#10B981"),
});
export type SportInput = z.input<typeof sportInput>;

export async function createSport(userId: string, input: SportInput, source = "usuario"): Promise<CalResult> {
  const p = sportInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const dup = await rec.tx.select({ id: sports.id }).from(sports).where(and(eq(sports.userId, userId), eq(sports.name, p.data.name)));
    if (dup.length) throw new UserError(`Ya tienes un deporte llamado «${p.data.name}».`);
    const [row] = await rec.tx.insert(sports).values({ ...p.data, userId }).returning();
    rec.created("sports", { id: row.id });
    return { summary: `Añadido el deporte «${row.name}»`, id: row.id, check: [] };
  });
}

export async function updateSport(userId: string, id: string, input: Partial<SportInput>, source = "usuario"): Promise<CalResult> {
  // Sin valores por defecto: solo cambia lo que se envía.
  const p = sportInput.partial().safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const patch = Object.fromEntries(Object.entries(p.data).filter(([k]) => k in input));
  return run(userId, source, async (rec) => {
    const s = await ownSport(rec.tx, userId, id);
    if (patch.name && patch.name !== s.name) {
      const dup = await rec.tx.select({ id: sports.id }).from(sports).where(and(eq(sports.userId, userId), eq(sports.name, patch.name as string), ne(sports.id, id)));
      if (dup.length) throw new UserError(`Ya tienes un deporte llamado «${patch.name}».`);
    }
    await rec.before("sports", { id });
    await rec.tx.update(sports).set(patch).where(eq(sports.id, id));
    return { summary: `Guardado el perfil de «${(patch.name as string) ?? s.name}»`, id, check: [] };
  });
}

/** Borra un deporte con sus rutinas y su historial. No se puede deshacer: la interfaz pide confirmación antes. */
export async function deleteSport(userId: string, id: string): Promise<CalResult> {
  try {
    const s = await ownSport(db, userId, id);
    await db.delete(sports).where(and(eq(sports.id, id), eq(sports.userId, userId)));
    return okMsg(`Eliminado «${s.name}» con sus rutinas y su historial. Sus actividades del calendario se conservan.`);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

// ---------- Ejercicios ----------
/** Añade los ejercicios habituales a la biblioteca de la persona (una vez; no se duplican). */
export async function ensureExerciseLibrary(userId: string) {
  const [one] = await db.select({ id: exercises.id }).from(exercises).where(eq(exercises.userId, userId)).limit(1);
  if (one) return;
  await db.insert(exercises).values(EXERCISE_LIBRARY.map((e) => ({ ...e, userId }))).onConflictDoNothing();
}

export const exerciseInput = z.object({
  name: z.string().trim().min(1, "Escribe el nombre del ejercicio.").max(80, "El nombre es demasiado largo."),
  muscleGroup: z.enum(MUSCLE_GROUPS, "Elige el grupo muscular."),
  equipment: optText(60), notes: optText(500),
  targetKg: kg.default(null), targetReps: z.number().int().min(1).max(500).nullable().default(null),
});
export type ExerciseInput = z.input<typeof exerciseInput>;

export async function createExercise(userId: string, input: ExerciseInput, source = "usuario"): Promise<CalResult> {
  const p = exerciseInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const dup = await rec.tx.select({ id: exercises.id }).from(exercises).where(and(eq(exercises.userId, userId), eq(exercises.name, p.data.name)));
    if (dup.length) throw new UserError(`Ya tienes el ejercicio «${p.data.name}».`);
    const [row] = await rec.tx.insert(exercises).values({ ...p.data, targetKg: p.data.targetKg?.toString() ?? null, userId }).returning();
    rec.created("exercises", { id: row.id });
    return { summary: `Añadido el ejercicio «${row.name}»`, id: row.id, check: [] };
  });
}

export async function updateExercise(userId: string, id: string, input: Partial<ExerciseInput>, source = "usuario"): Promise<CalResult> {
  const p = exerciseInput.partial().safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const patch: Record<string, unknown> = Object.fromEntries(Object.entries(p.data).filter(([k]) => k in input));
  if ("targetKg" in patch) patch.targetKg = patch.targetKg == null ? null : String(patch.targetKg);
  return run(userId, source, async (rec) => {
    const e = await ownExercise(rec.tx, userId, id);
    if (patch.name && patch.name !== e.name) {
      const dup = await rec.tx.select({ id: exercises.id }).from(exercises).where(and(eq(exercises.userId, userId), eq(exercises.name, patch.name as string), ne(exercises.id, id)));
      if (dup.length) throw new UserError(`Ya tienes el ejercicio «${patch.name}».`);
    }
    await rec.before("exercises", { id });
    await rec.tx.update(exercises).set(patch).where(eq(exercises.id, id));
    const goal = "targetKg" in patch || "targetReps" in patch;
    return { summary: goal ? `Guardada la marca objetivo de «${e.name}»` : `Guardado «${(patch.name as string) ?? e.name}»`, id, check: [] };
  });
}

/** Borra un ejercicio y sus series registradas. No se puede deshacer: la interfaz pide confirmación. */
export async function deleteExercise(userId: string, id: string): Promise<CalResult> {
  try {
    const e = await ownExercise(db, userId, id);
    await db.delete(exercises).where(and(eq(exercises.id, id), eq(exercises.userId, userId)));
    return okMsg(`Eliminado el ejercicio «${e.name}».`);
  } catch (err) {
    if (err instanceof UserError) return fail(err.message);
    throw err;
  }
}

// ---------- Rutinas ----------
const routineItem = z.object({
  exerciseId: uuid("Ejercicio no válido."),
  sets: z.number().int().min(1, "Al menos 1 serie.").max(20, "Como mucho 20 series."),
  repsMin: z.number().int().min(1, "Repeticiones no válidas.").max(200),
  repsMax: z.number().int().min(1, "Repeticiones no válidas.").max(200),
  weightKg: kg.default(null),
  restSec: z.number().int().min(0).max(900, "Descanso máximo: 15 minutos.").default(90),
  notes: optText(300),
}).refine((i) => i.repsMax >= i.repsMin, "El máximo de repeticiones no puede ser menor que el mínimo.");
export const routineInput = z.object({
  sportId: uuid("Deporte no válido."),
  name: z.string().trim().min(1, "Escribe el nombre de la rutina.").max(80, "El nombre es demasiado largo."),
  notes: optText(1000),
  items: z.array(routineItem).max(40, "Como mucho 40 ejercicios."),
});
export type RoutineInput = z.input<typeof routineInput>;

async function insertItems(rec: Recorder, routineId: string, items: z.infer<typeof routineItem>[]) {
  if (!items.length) return;
  const rows = await rec.tx.insert(routineExercises).values(items.map((i, n) => ({
    routineId, exerciseId: i.exerciseId, sortOrder: n, sets: i.sets, repsMin: i.repsMin, repsMax: i.repsMax,
    weightKg: i.weightKg == null ? null : String(i.weightKg), restSec: i.restSec, notes: i.notes,
  }))).returning({ id: routineExercises.id });
  for (const r of rows) rec.created("routineExercises", { id: r.id });
}

export async function createRoutine(userId: string, input: RoutineInput, source = "usuario"): Promise<CalResult> {
  const p = routineInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  return run(userId, source, async (rec) => {
    const s = await ownSport(rec.tx, userId, d.sportId);
    if (s.kind !== "gimnasio") throw new UserError("Las rutinas con ejercicios son para deportes de gimnasio.");
    await ownExercises(rec.tx, userId, d.items.map((i) => i.exerciseId));
    const [row] = await rec.tx.insert(routines).values({ userId, sportId: s.id, name: d.name, notes: d.notes }).returning();
    rec.created("routines", { id: row.id });
    await insertItems(rec, row.id, d.items);
    return { summary: `Creada la rutina «${row.name}» (${d.items.length} ejercicios)`, id: row.id, check: [] };
  });
}

export async function updateRoutine(userId: string, id: string, input: Omit<RoutineInput, "sportId">, source = "usuario"): Promise<CalResult> {
  const p = routineInput.omit({ sportId: true }).safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  return run(userId, source, async (rec) => {
    await ownRoutine(rec.tx, userId, id);
    await ownExercises(rec.tx, userId, d.items.map((i) => i.exerciseId));
    await rec.before("routines", { id });
    await rec.tx.update(routines).set({ name: d.name, notes: d.notes }).where(eq(routines.id, id));
    const old = await rec.tx.select({ id: routineExercises.id }).from(routineExercises).where(eq(routineExercises.routineId, id));
    for (const o of old) await rec.before("routineExercises", { id: o.id });
    await rec.tx.delete(routineExercises).where(eq(routineExercises.routineId, id));
    await insertItems(rec, id, d.items);
    return { summary: `Guardada la rutina «${d.name}»`, id, check: [] };
  });
}

export async function deleteRoutine(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const r = await ownRoutine(rec.tx, userId, id);
    const items = await rec.tx.select({ id: routineExercises.id }).from(routineExercises).where(eq(routineExercises.routineId, id));
    await rec.before("routines", { id });
    for (const i of items) await rec.before("routineExercises", { id: i.id });
    await rec.tx.delete(routines).where(eq(routines.id, id));
    return { summary: `Eliminada la rutina «${r.name}» (su historial se conserva)`, check: [] };
  });
}

// ---------- Horario en el calendario ----------
const minutes = z.number().int().min(0, "Hora no válida.").max(27 * 60, "Hora no válida.");
const duration = z.number().int().min(5, "La duración mínima es de 5 minutos.").max(16 * 60, "Duración no válida.");
export const scheduleInput = z.object({
  sportId: uuid("Deporte no válido."), routineId: uuid("Rutina no válida.").nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Elige al menos un día de la semana.").max(7).transform((w) => [...new Set(w)].sort()),
  startMin: minutes, durationMin: duration, startsOn: isoDate, endsOn: isoDate.nullable().default(null),
}).refine((s) => !s.endsOn || s.endsOn >= s.startsOn, "La fecha de fin no puede ser anterior a la de inicio.")
  .refine((s) => s.startMin + s.durationMin <= 28 * 60, "No puede terminar después de las 04:00 del día siguiente.");

async function trainingTitle(tx: Tx, userId: string, sportId: string, routineId: string | null) {
  const s = await ownSport(tx, userId, sportId);
  if (!routineId) return { title: s.name, sport: s };
  const r = await ownRoutine(tx, userId, routineId);
  if (r.sportId !== s.id) throw new UserError("Esa rutina es de otro deporte.");
  return { title: `${s.name}: ${r.name}`, sport: s };
}

/** Pone un entrenamiento fijo en el calendario (se repite cada semana). */
export async function scheduleTraining(userId: string, input: z.input<typeof scheduleInput>, source = "usuario"): Promise<CalResult> {
  const p = scheduleInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  return run(userId, source, async (rec) => {
    const { title } = await trainingTitle(rec.tx, userId, d.sportId, d.routineId);
    const categoryId = await trainingCategory(rec.tx, userId);
    const [row] = await rec.tx.insert(recurringSeries).values({
      userId, title, categoryId, weekdays: d.weekdays, startMin: d.startMin, durationMin: d.durationMin,
      startsOn: d.startsOn, endsOn: d.endsOn, sportId: d.sportId, routineId: d.routineId,
    }).returning();
    rec.created("recurringSeries", { id: row.id });
    let first: string | null = null;
    for (let i = 0, day = d.startsOn; i < 7; i++, day = addDays(day, 1)) if (seriesOccursOn(row, day)) { first = day; break; }
    const days = d.weekdays.map((w) => ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"][w]);
    return { summary: `«${title}» en el calendario: ${days.join(", ")} a las ${formatMinutes(d.startMin)}`, id: row.id, check: first ? [{ key: `${row.id}@${first}`, date: first }] : [] };
  });
}

// ---------- Sesiones ----------
const setInput = z.object({
  exerciseId: uuid("Ejercicio no válido."),
  reps: z.number().int().min(0, "Repeticiones no válidas.").max(500, "Repeticiones no válidas."),
  weightKg: kg.default(null),
  restSec: z.number().int().min(0).max(1800).nullable().default(null),
});
export const sessionInput = z.object({
  sportId: uuid("Deporte no válido."), routineId: uuid("Rutina no válida.").nullable().default(null),
  date: isoDate, startMin: minutes.nullable().default(null),
  durationMin: z.number().int().min(1, "Indica cuánto duró.").max(16 * 60, "Duración no válida."),
  effort: z.number().int().min(1).max(10).nullable().default(null),
  notes: optText(2000),
  metrics: z.record(z.string().regex(/^[a-z0-9_]{1,40}$/), z.number().min(0, "Los valores no pueden ser negativos.").max(1_000_000)).default({}),
  sets: z.array(setInput).max(300, "Demasiadas series.").default([]),
  occurrenceKey: z.string().max(80).nullable().default(null),
});
export type SessionInput = z.input<typeof sessionInput>;
type SessionData = z.infer<typeof sessionInput>;

async function checkSession(tx: Tx, userId: string, d: SessionData) {
  const s = await ownSport(tx, userId, d.sportId);
  if (d.routineId) {
    const r = await ownRoutine(tx, userId, d.routineId);
    if (r.sportId !== s.id) throw new UserError("Esa rutina es de otro deporte.");
  }
  const allowed = new Set((s.metrics ?? []).map((m) => m.key));
  for (const k of Object.keys(d.metrics)) if (!allowed.has(k)) throw new UserError("Hay una métrica que no es de este deporte.");
  const ex = await ownExercises(tx, userId, d.sets.map((x) => x.exerciseId));
  if (d.sets.length && s.kind !== "gimnasio") throw new UserError("Las series con ejercicios son para deportes de gimnasio.");
  return { sport: s, ex };
}

/** Marca como hecha la actividad del calendario de la que viene la sesión. */
async function completeOccurrence(rec: Recorder, userId: string, key: string) {
  if (key.includes("@")) {
    const [sid, od] = key.split("@");
    if (!z.uuid().safeParse(sid).success || !isISODate(od)) throw new UserError("Actividad del calendario no válida.");
    const [s] = await rec.tx.select().from(recurringSeries).where(and(eq(recurringSeries.id, sid), eq(recurringSeries.userId, userId)));
    if (!s || !seriesOccursOn(s, od)) throw new UserError("No se ha encontrado esa actividad del calendario.");
    const ck = { seriesId: s.id, originalDate: od };
    await rec.before("seriesCompletions", ck);
    await rec.tx.insert(seriesCompletions).values(ck).onConflictDoNothing();
    return;
  }
  if (!z.uuid().safeParse(key).success) throw new UserError("Actividad del calendario no válida.");
  const [a] = await rec.tx.select().from(activities).where(and(eq(activities.id, key), eq(activities.userId, userId)));
  if (!a) throw new UserError("No se ha encontrado esa actividad del calendario.");
  await rec.before("activities", { id: a.id });
  await rec.tx.update(activities).set({ done: true }).where(eq(activities.id, a.id));
}

async function insertSets(rec: Recorder, sessionId: string, sets: SessionData["sets"]) {
  if (!sets.length) return;
  const rows = await rec.tx.insert(sessionSets).values(sets.map((x, i) => ({
    sessionId, exerciseId: x.exerciseId, idx: i, reps: x.reps, weightKg: x.weightKg == null ? null : String(x.weightKg), restSec: x.restSec,
  }))).returning({ id: sessionSets.id });
  for (const r of rows) rec.created("sessionSets", { id: r.id });
}

/** Récords que se baten respecto a todas las sesiones anteriores (de otras sesiones). */
async function recordsFor(tx: Tx, userId: string, d: SessionData, ex: Map<string, { name: string }>, excludeSession?: string) {
  const ids = [...new Set(d.sets.map((x) => x.exerciseId))];
  if (!ids.length) return [];
  const prev = await tx.select({ exerciseId: sessionSets.exerciseId, reps: sessionSets.reps, weightKg: sessionSets.weightKg })
    .from(sessionSets).innerJoin(workoutSessions, eq(sessionSets.sessionId, workoutSessions.id))
    .where(and(eq(workoutSessions.userId, userId), inArray(sessionSets.exerciseId, ids), excludeSession ? ne(workoutSessions.id, excludeSession) : undefined));
  const out: string[] = [];
  for (const id of ids) {
    const before = prev.filter((p) => p.exerciseId === id).map((p) => ({ reps: p.reps, weightKg: num(p.weightKg) }));
    const now = d.sets.filter((x) => x.exerciseId === id && x.reps > 0).map((x) => ({ reps: x.reps, weightKg: x.weightKg }));
    const rec = newRecords(before, now);
    if (rec.length) out.push(`${ex.get(id)?.name}: ${rec.join(", ")}`);
  }
  return out;
}

export async function logSession(userId: string, input: SessionInput, source = "usuario"): Promise<CalResult & { records?: string[] }> {
  const p = sessionInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  let records: string[] = [];
  const r = await run(userId, source, async (rec) => {
    const { sport, ex } = await checkSession(rec.tx, userId, d);
    records = await recordsFor(rec.tx, userId, d, ex);
    const [row] = await rec.tx.insert(workoutSessions).values({
      userId, sportId: sport.id, routineId: d.routineId, date: d.date, startMin: d.startMin, durationMin: d.durationMin,
      effort: d.effort, notes: d.notes, metrics: d.metrics, occurrenceKey: d.occurrenceKey,
    }).returning();
    rec.created("workoutSessions", { id: row.id });
    await insertSets(rec, row.id, d.sets);
    if (d.occurrenceKey) await completeOccurrence(rec, userId, d.occurrenceKey);
    const extra = records.length ? ` ¡Récord! ${records.join(" · ")}.` : "";
    return { summary: `Registrado «${sport.name}» del ${longDate(d.date).toLowerCase()} (${d.durationMin} min)`, message: `Entrenamiento registrado.${extra}`, id: row.id, check: [] };
  });
  return r.ok ? { ...r, records } : r;
}

export async function updateSession(userId: string, id: string, input: SessionInput, source = "usuario"): Promise<CalResult> {
  const p = sessionInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  return run(userId, source, async (rec) => {
    const [old] = await rec.tx.select().from(workoutSessions).where(and(eq(workoutSessions.id, id), eq(workoutSessions.userId, userId)));
    if (!old) throw new UserError("No se ha encontrado el entrenamiento.");
    const { sport, ex } = await checkSession(rec.tx, userId, d);
    const records = await recordsFor(rec.tx, userId, d, ex, id);
    await rec.before("workoutSessions", { id });
    await rec.tx.update(workoutSessions).set({
      sportId: sport.id, routineId: d.routineId, date: d.date, startMin: d.startMin, durationMin: d.durationMin,
      effort: d.effort, notes: d.notes, metrics: d.metrics,
    }).where(eq(workoutSessions.id, id));
    const sets = await rec.tx.select({ id: sessionSets.id }).from(sessionSets).where(eq(sessionSets.sessionId, id));
    for (const s of sets) await rec.before("sessionSets", { id: s.id });
    await rec.tx.delete(sessionSets).where(eq(sessionSets.sessionId, id));
    await insertSets(rec, id, d.sets);
    const extra = records.length ? ` ¡Récord! ${records.join(" · ")}.` : "";
    return { summary: `Guardado el entrenamiento de «${sport.name}» del ${longDate(d.date).toLowerCase()}`, message: `Entrenamiento guardado.${extra}`, id, check: [] };
  });
}

export async function deleteSession(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    if (!z.uuid().safeParse(id).success) throw new UserError("Entrenamiento no válido.");
    const [s] = await rec.tx.select().from(workoutSessions).where(and(eq(workoutSessions.id, id), eq(workoutSessions.userId, userId)));
    if (!s) throw new UserError("No se ha encontrado el entrenamiento.");
    const sport = await ownSport(rec.tx, userId, s.sportId);
    // Al deshacer se restaura en orden inverso: primero la sesión y luego sus series.
    const sets = await rec.tx.select({ id: sessionSets.id }).from(sessionSets).where(eq(sessionSets.sessionId, id));
    for (const x of sets) await rec.before("sessionSets", { id: x.id });
    await rec.before("workoutSessions", { id });
    await rec.tx.delete(workoutSessions).where(eq(workoutSessions.id, id));
    return { summary: `Eliminado el entrenamiento de «${sport.name}» del ${longDate(s.date).toLowerCase()}`, check: [] };
  });
}

/** Texto corto de una serie: «8 × 60 kg». */
export const setText = (reps: number, weightKg: number | null) => `${reps} × ${weightKg == null ? "peso corporal" : `${fmt(weightKg, 2)} kg`}`;
