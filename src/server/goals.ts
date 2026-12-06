import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { isISODate, todayISO } from "@/lib/dates";
import { canContain, LEVEL_LABEL, LEVELS, periodLabel, periodStartOf, shiftPeriod, type GoalLevel } from "@/lib/goals";
import { goalsWithProgress } from "@/lib/goal-data";
import { checkRefs, run, UserError, type CalResult } from "./calendar";
import type { Tx } from "./changes";

/**
 * Servicios de objetivos: la única puerta para crearlos, cambiarlos o borrarlos
 * (los usan la interfaz y el asistente). Todo se valida y queda en el registro para poder deshacerlo.
 */

const { goals, tasks, activities, categories, goalReviews } = schema;
const fail = (error: string): CalResult => ({ ok: false, error });

const isoDate = z.string().refine(isISODate, "Fecha no válida.");
const level = z.enum(["diario", "semanal", "mensual", "anual"]);
const metric = z.enum(["manual", "horas", "sesiones", "tareas"]);
const prio = z.enum(["alta", "media", "baja"]);

const goalFields = {
  title: z.string().trim().min(1, "Escribe el objetivo.").max(200, "El título es demasiado largo."),
  parentId: z.uuid("Objetivo superior no válido.").nullable(),
  measurable: z.boolean(),
  metric,
  target: z.number().positive("La meta debe ser mayor que 0.").max(100000, "La meta es demasiado grande.").nullable(),
  unit: z.string().trim().max(30, "La unidad es demasiado larga.").nullable(),
  categoryId: z.uuid("Categoría no válida.").nullable(),
  subjectId: z.uuid("Asignatura no válida.").nullable(),
  deadline: isoDate.nullable(),
  priority: prio,
  notes: z.string().trim().max(2000, "Las notas son demasiado largas.").nullable(),
};

export const goalInput = z.object({
  level,
  /** Cualquier día del periodo (se guarda el primero). */
  date: isoDate,
  ...goalFields,
  parentId: goalFields.parentId.default(null),
  measurable: z.boolean().default(false),
  metric: metric.default("manual"),
  target: goalFields.target.default(null),
  unit: goalFields.unit.default(null),
  categoryId: goalFields.categoryId.default(null),
  subjectId: goalFields.subjectId.default(null),
  deadline: goalFields.deadline.default(null),
  priority: prio.default("media"),
  notes: goalFields.notes.default(null),
});
export type GoalInput = z.input<typeof goalInput>;

export const goalPatch = z.object({ ...goalFields, date: isoDate }).partial();
export type GoalPatch = z.input<typeof goalPatch>;

const PERIOD_NAME: Record<GoalLevel, string> = { diario: "día", semanal: "semana", mensual: "mes", anual: "año" };

type Measure = { measurable: boolean; metric: z.infer<typeof metric>; target: number | null; unit: string | null };
function normalize<T extends Measure>(g: T): T {
  if (!g.measurable) return { ...g, metric: "manual" as const, target: null };
  if (g.target == null) throw new UserError("Indica la meta (cuánto quieres conseguir).");
  return g;
}

async function ownGoal(tx: Tx, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Objetivo no válido.");
  const [g] = await tx.select().from(goals).where(and(eq(goals.id, id), eq(goals.userId, userId)));
  if (!g) throw new UserError("No se ha encontrado el objetivo.");
  return g;
}

/** El objetivo superior debe ser de un nivel mayor y su periodo debe contener al del objetivo. */
async function checkParent(tx: Tx, userId: string, parentId: string | null, lvl: GoalLevel, start: string) {
  if (!parentId) return;
  const p = await ownGoal(tx, userId, parentId);
  if (LEVELS.indexOf(p.level) <= LEVELS.indexOf(lvl)) throw new UserError(`Un objetivo ${LEVEL_LABEL[lvl].toLowerCase()} solo puede formar parte de uno de un periodo mayor.`);
  if (!canContain(p, lvl, start)) {
    throw new UserError(`Este objetivo queda fuera del periodo de «${p.title}» (${periodLabel(p.level, p.periodStart).toLowerCase()}).`);
  }
}

export async function createGoal(userId: string, input: GoalInput, source = "usuario"): Promise<CalResult> {
  const p = goalInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const g = normalize(p.data);
    const periodStart = periodStartOf(g.level, g.date);
    await checkRefs(rec.tx, userId, g.categoryId, g.subjectId);
    await checkParent(rec.tx, userId, g.parentId, g.level, periodStart);
    const [row] = await rec.tx.insert(goals).values({
      userId, level: g.level, title: g.title, parentId: g.parentId, measurable: g.measurable, metric: g.metric,
      target: g.target == null ? null : String(g.target), unit: g.unit || null, categoryId: g.categoryId, subjectId: g.subjectId,
      periodStart, deadline: g.deadline, priority: g.priority, notes: g.notes || null,
    }).returning();
    rec.created("goals", { id: row.id });
    return { summary: `Creado el objetivo «${row.title}» (${periodLabel(row.level, row.periodStart, todayISO()).toLowerCase()})`, id: row.id, check: [] };
  });
}

export async function updateGoal(userId: string, id: string, patch: GoalPatch, source = "usuario"): Promise<CalResult> {
  const pp = goalPatch.safeParse(patch);
  if (!pp.success) return fail(pp.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const cur = await ownGoal(rec.tx, userId, id);
    const d = pp.data;
    const next = normalize({
      title: d.title ?? cur.title,
      parentId: d.parentId !== undefined ? d.parentId : cur.parentId,
      measurable: d.measurable ?? cur.measurable,
      metric: d.metric ?? cur.metric,
      target: d.target !== undefined ? d.target : cur.target == null ? null : Number(cur.target),
      unit: d.unit !== undefined ? d.unit : cur.unit,
      categoryId: d.categoryId !== undefined ? d.categoryId : cur.categoryId,
      subjectId: d.subjectId !== undefined ? d.subjectId : cur.subjectId,
      deadline: d.deadline !== undefined ? d.deadline : cur.deadline,
      priority: d.priority ?? cur.priority,
      notes: d.notes !== undefined ? d.notes : cur.notes,
    });
    const periodStart = d.date ? periodStartOf(cur.level, d.date) : cur.periodStart;
    if (periodStart !== cur.periodStart) {
      const kids = await rec.tx.select({ id: goals.id }).from(goals).where(eq(goals.parentId, id));
      if (kids.length) throw new UserError("Tiene objetivos más pequeños: no se puede cambiar de periodo.");
    }
    if (next.parentId === id) throw new UserError("Un objetivo no puede formar parte de sí mismo.");
    await checkRefs(rec.tx, userId, d.categoryId, d.subjectId);
    await checkParent(rec.tx, userId, next.parentId, cur.level, periodStart);
    await rec.before("goals", { id });
    await rec.tx.update(goals).set({
      ...next, target: next.target == null ? null : String(next.target), unit: next.unit || null, notes: next.notes || null, periodStart,
    }).where(eq(goals.id, id));
    return { summary: `Editado el objetivo «${next.title}»`, id, check: [] };
  });
}

/** Borra un objetivo. Sus objetivos más pequeños, tareas y actividades se conservan (quedan sin objetivo). */
export async function deleteGoal(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const g = await ownGoal(rec.tx, userId, id);
    const [kids, ts, acts] = await Promise.all([
      rec.tx.select({ id: goals.id }).from(goals).where(eq(goals.parentId, id)),
      rec.tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.goalId, id)),
      rec.tx.select({ id: activities.id }).from(activities).where(eq(activities.goalId, id)),
    ]);
    for (const k of kids) await rec.before("goals", { id: k.id });
    for (const t of ts) await rec.before("tasks", { id: t.id });
    for (const a of acts) await rec.before("activities", { id: a.id });
    await rec.before("goals", { id });
    await rec.tx.delete(goals).where(eq(goals.id, id));
    const extra = kids.length ? ` (sus ${kids.length === 1 ? "objetivo más pequeño sigue" : `${kids.length} objetivos más pequeños siguen`} como independientes)` : "";
    return { summary: `Eliminado el objetivo «${g.title}»${extra}`, check: [] };
  });
}

export async function setGoalDone(userId: string, id: string, done: boolean, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const g = await ownGoal(rec.tx, userId, id);
    await rec.before("goals", { id });
    await rec.tx.update(goals).set({ done }).where(eq(goals.id, id));
    return { summary: `«${g.title}» ${done ? "marcado como cumplido" : "marcado como pendiente"}`, id, check: [] };
  });
}

/** Apunta el valor actual de un objetivo «lo apunto yo» (p. ej. páginas leídas). */
export async function logGoalProgress(userId: string, id: string, value: number, source = "usuario"): Promise<CalResult> {
  const v = z.number().min(0, "El valor no puede ser negativo.").max(100000, "Valor demasiado grande.").safeParse(value);
  if (!v.success) return fail(v.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const g = await ownGoal(rec.tx, userId, id);
    if (!g.measurable || g.metric !== "manual") throw new UserError("El progreso de este objetivo se calcula solo con tus datos reales.");
    await rec.before("goals", { id });
    await rec.tx.update(goals).set({ current: String(v.data) }).where(eq(goals.id, id));
    return { summary: `Progreso de «${g.title}»: ${v.data.toLocaleString("es-ES")}${g.target ? ` de ${Number(g.target).toLocaleString("es-ES")}` : ""}${g.unit ? " " + g.unit : ""}`, id, check: [] };
  });
}

/** Copia un objetivo (sin su progreso) al periodo siguiente: «pasarlo a la semana que viene». */
export async function copyGoalToNextPeriod(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const g = await ownGoal(rec.tx, userId, id);
    const start = shiftPeriod(g.level, g.periodStart, 1);
    const dup = await rec.tx.select({ id: goals.id }).from(goals).where(and(eq(goals.userId, userId), eq(goals.level, g.level), eq(goals.periodStart, start), eq(goals.title, g.title)));
    if (dup.length) throw new UserError(`«${g.title}» ya está en ${PERIOD_NAME[g.level] === "semana" ? "la semana" : `el ${PERIOD_NAME[g.level]}`} siguiente.`);
    // Sigue formando parte del mismo objetivo superior si el nuevo periodo cabe en el suyo.
    let parentId = g.parentId;
    if (parentId) {
      const [p] = await rec.tx.select().from(goals).where(eq(goals.id, parentId));
      if (!p || !canContain(p, g.level, start)) parentId = null;
    }
    const [row] = await rec.tx.insert(goals).values({
      userId, level: g.level, title: g.title, parentId, measurable: g.measurable, metric: g.metric, target: g.target, unit: g.unit,
      categoryId: g.categoryId, subjectId: g.subjectId, periodStart: start, priority: g.priority, notes: g.notes,
    }).returning();
    rec.created("goals", { id: row.id });
    return { summary: `«${g.title}» pasado a ${periodLabel(g.level, start, todayISO()).toLowerCase()}`, id: row.id, check: [] };
  });
}

/**
 * Reparte en bloques planificables las horas que faltan de un objetivo de horas.
 * Los bloques quedan en «Por planificar» con fecha límite el fin del periodo; el planificador del calendario los coloca.
 */
export async function planGoalBlocks(userId: string, id: string, blockMin = 60, source = "usuario"): Promise<CalResult> {
  const b = z.number().int().min(15).max(240).safeParse(blockMin);
  if (!b.success) return fail("Duración de bloque no válida.");
  const { picked } = await goalsWithProgress(userId, (g) => g.id === id);
  const gp = picked[0];
  if (!gp) return fail("No se ha encontrado el objetivo.");
  if (!gp.measurable || gp.metric !== "horas" || !gp.target) return fail("Solo se pueden repartir objetivos de horas.");
  const today = todayISO();
  if (gp.periodEnd < today) return fail("El periodo de este objetivo ya ha terminado.");
  return run(userId, source, async (rec) => {
    // Lo que ya está previsto (ligado al objetivo y sin completar) también cuenta, para no duplicar bloques.
    const pending = await rec.tx.select({ durationMin: activities.durationMin }).from(activities).where(and(
      eq(activities.userId, userId), eq(activities.goalId, id), eq(activities.done, false),
      or(isNull(activities.date), and(sql`${activities.date} >= ${today}`, sql`${activities.date} <= ${gp.periodEnd}`)),
    ));
    const plannedMin = pending.reduce((a, p) => a + p.durationMin, 0);
    const leftMin = Math.round((Number(gp.target) - (gp.progress.value ?? 0)) * 60) - plannedMin;
    if (leftMin <= 0) throw new UserError(plannedMin ? "Las horas que faltan ya están previstas en el calendario o en «Por planificar»." : "Este objetivo ya está cumplido.");
    let categoryId = gp.categoryId;
    if (!categoryId) {
      const [c] = await rec.tx.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "estudio")));
      categoryId = c?.id ?? null;
    }
    if (!categoryId) throw new UserError("Elige una categoría para el objetivo.");
    const sizes: number[] = [];
    for (let left = leftMin; left > 0 && sizes.length < 40; left -= b.data) sizes.push(Math.max(15, Math.ceil(Math.min(b.data, left) / 15) * 15));
    const rows = await rec.tx.insert(activities).values(sizes.map((du) => ({
      userId, title: gp.title, categoryId: categoryId!, subjectId: gp.subjectId, kind: "planificable" as const,
      durationMin: du, priority: gp.priority, dueDate: gp.periodEnd < today ? today : gp.periodEnd, goalId: id,
    }))).returning({ id: activities.id });
    for (const r of rows) rec.created("activities", { id: r.id });
    const h = (m: number) => (m % 60 ? `${(m / 60).toLocaleString("es-ES", { maximumFractionDigits: 2 })} h` : `${m / 60} h`);
    return {
      summary: `${rows.length === 1 ? "Creado 1 bloque" : `Creados ${rows.length} bloques`} (${h(sizes.reduce((a, s) => a + s, 0))}) para «${gp.title}» en «Por planificar»`,
      message: `${rows.length === 1 ? "Creado 1 bloque" : `Creados ${rows.length} bloques`} en «Por planificar». En el calendario, pulsa «Planificar» para colocarlos en tus huecos libres.`,
      check: [],
    };
  });
}

/** Guarda las notas de la revisión semanal. */
export async function saveReview(userId: string, weekStart: string, notes: string): Promise<CalResult> {
  const p = z.object({ weekStart: isoDate, notes: z.string().max(5000, "Las notas son demasiado largas.") }).safeParse({ weekStart, notes });
  if (!p.success) return fail(p.error.issues[0].message);
  const ws = periodStartOf("semanal", p.data.weekStart);
  await db.insert(goalReviews).values({ userId, weekStart: ws, notes: p.data.notes })
    .onConflictDoUpdate({ target: [goalReviews.userId, goalReviews.weekStart], set: { notes: p.data.notes, updatedAt: new Date() } });
  return { ok: true, message: "Revisión guardada.", changeId: null, conflicts: [] };
}
