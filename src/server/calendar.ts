import "server-only";
import { and, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { getOccurrences } from "@/lib/data";
import { addDays, formatMinutes, isISODate, longDate, weekday } from "@/lib/dates";
import { seriesOccursOn } from "@/lib/occurrences";
import { Recorder, type Tx } from "./changes";
import { cancelClassesOn, holidayDays, holidayMap, reapplyHolidays, restoreClassesOn } from "./holidays";

/**
 * Servicios del calendario: la ÚNICA puerta para cambiar actividades y series.
 * Los usan las acciones de la interfaz y, en la Fase 6, las herramientas del asistente.
 * - Validan todo (Zod) y comprueban que lo que se toca es del usuario.
 * - Nunca borran ni sobrescriben otra actividad por un solape: lo devuelven como aviso.
 * - Cada cambio queda en el registro y se puede deshacer.
 */

const { activities, recurringSeries, seriesExceptions, seriesCompletions, categories, subjects, tasks } = schema;

export type ConflictNote = { title: string; with: string; date: string; startMin: number; durationMin: number };
export type CalResult =
  | { ok: true; message: string; changeId: string | null; id?: string; conflicts: ConflictNote[] }
  | { ok: false; error: string };

/** Error explicable al usuario (validación o regla de negocio). */
export class UserError extends Error {}
const fail = (error: string): CalResult => ({ ok: false, error });

// ---------- Validación ----------
const isoDate = z.string().refine(isISODate, "Fecha no válida.");
const minutes = z.number().int().min(0, "Hora no válida.").max(27 * 60, "Hora no válida.");
const duration = z.number().int().min(5, "La duración mínima es de 5 minutos.").max(16 * 60, "La duración máxima es de 16 horas.");
const title = z.string().trim().min(1, "Escribe un título.").max(200, "El título es demasiado largo.");
const prio = z.enum(["alta", "media", "baja"]);
const notes = z.string().trim().max(2000, "Las notas son demasiado largas.").nullable();

const activityFields = {
  title, categoryId: z.uuid("Categoría no válida."), subjectId: z.uuid("Asignatura no válida.").nullable(),
  kind: z.enum(["puntual", "planificable"]), date: isoDate.nullable(), startMin: minutes.nullable(), durationMin: duration,
  allDay: z.boolean(), endDate: isoDate.nullable(), priority: prio, dueDate: isoDate.nullable(), notes,
  goalId: z.uuid("Objetivo no válido.").nullable(),
};
const activityShape = z.object({
  ...activityFields,
  subjectId: activityFields.subjectId.default(null), kind: activityFields.kind.default("puntual"),
  date: activityFields.date.default(null), startMin: activityFields.startMin.default(null), durationMin: duration.default(60),
  allDay: z.boolean().default(false), endDate: activityFields.endDate.default(null),
  priority: prio.default("media"), dueDate: activityFields.dueDate.default(null), notes: notes.default(null),
  goalId: activityFields.goalId.default(null),
});
type ActivityData = z.infer<typeof activityShape>;

function checkActivity(a: ActivityData): string | null {
  if (a.allDay) {
    if (!a.date) return "Elige el día.";
    if (a.endDate && a.endDate < a.date) return "La fecha de fin no puede ser anterior a la de inicio.";
    return null;
  }
  if (a.kind === "puntual" && (!a.date || a.startMin == null)) return "Elige el día y la hora.";
  if ((a.date == null) !== (a.startMin == null)) return "Indica el día y la hora, o deja los dos vacíos para planificarla más tarde.";
  if (a.startMin != null && a.startMin + a.durationMin > 28 * 60) return "La actividad no puede terminar después de las 04:00 del día siguiente.";
  return null;
}

export const activityInput = activityShape.superRefine((a, ctx) => {
  const e = checkActivity(a);
  if (e) ctx.addIssue({ code: "custom", message: e });
});
export type ActivityInput = z.input<typeof activityInput>;

export const seriesInput = z.object({
  title, categoryId: z.uuid("Categoría no válida."), subjectId: z.uuid().nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Elige al menos un día de la semana.").max(7)
    .transform((w) => [...new Set(w)].sort()),
  startMin: minutes, durationMin: duration, startsOn: isoDate, endsOn: isoDate.nullable().default(null),
  locked: z.boolean().default(false), notes: notes.default(null),
}).refine((s) => !s.endsOn || s.endsOn >= s.startsOn, "La fecha de fin no puede ser anterior a la de inicio.")
  .refine((s) => s.startMin + s.durationMin <= 28 * 60, "La actividad no puede terminar después de las 04:00 del día siguiente.");
export type SeriesInput = z.input<typeof seriesInput>;

export const occurrenceChanges = z.object({
  title: title.optional(), date: isoDate.optional(), startMin: minutes.optional(), durationMin: duration.optional(),
  categoryId: z.uuid().optional(), subjectId: z.uuid().nullable().optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Elige al menos un día de la semana.").max(7).optional(),
  endsOn: isoDate.nullable().optional(), locked: z.boolean().optional(), notes: notes.optional(),
});
export type OccurrenceChanges = z.infer<typeof occurrenceChanges>;

// ---------- Utilidades ----------
const when = (date: string, startMin: number | null) =>
  `${longDate(date).toLowerCase()}${startMin != null ? ` a las ${formatMinutes(startMin)}` : ""}`;

export async function checkRefs(tx: Tx, userId: string, categoryId?: string | null, subjectId?: string | null, goalId?: string | null) {
  if (categoryId) {
    const c = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, categoryId), eq(categories.userId, userId)));
    if (!c.length) throw new UserError("Categoría no válida.");
  }
  if (subjectId) {
    const s = await tx.select({ id: subjects.id }).from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)));
    if (!s.length) throw new UserError("Asignatura no válida.");
  }
  if (goalId) {
    const g = await tx.select({ id: schema.goals.id }).from(schema.goals).where(and(eq(schema.goals.id, goalId), eq(schema.goals.userId, userId)));
    if (!g.length) throw new UserError("Objetivo no válido.");
  }
}

async function categoryKey(tx: Tx, categoryId: string) {
  const [c] = await tx.select({ key: categories.key }).from(categories).where(eq(categories.id, categoryId));
  return c?.key;
}

async function ownActivity(tx: Tx, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Actividad no válida.");
  const [a] = await tx.select().from(activities).where(and(eq(activities.id, id), eq(activities.userId, userId)));
  if (!a) throw new UserError("No se ha encontrado la actividad.");
  return a;
}

async function ownSeries(tx: Tx, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Serie no válida.");
  const [s] = await tx.select().from(recurringSeries).where(and(eq(recurringSeries.id, id), eq(recurringSeries.userId, userId)));
  if (!s) throw new UserError("No se ha encontrado la actividad recurrente.");
  return s;
}

async function exceptionFor(tx: Tx, seriesId: string, originalDate: string) {
  const [e] = await tx.select().from(seriesExceptions).where(and(eq(seriesExceptions.seriesId, seriesId), eq(seriesExceptions.originalDate, originalDate)));
  return e;
}

/** Solapes de las actividades indicadas, ya guardadas. */
export async function conflictsFor(userId: string, targets: { key: string; date: string | null }[]): Promise<ConflictNote[]> {
  const dated = targets.filter((t): t is { key: string; date: string } => !!t.date);
  if (!dated.length) return [];
  const dates = dated.map((t) => t.date).sort();
  const occ = await getOccurrences(userId, dates[0], dates[dates.length - 1]);
  const byKey = new Map(occ.map((o) => [o.key, o]));
  const out: ConflictNote[] = [];
  const seen = new Set<string>();
  for (const t of dated) {
    const o = byKey.get(t.key);
    if (!o) continue;
    for (const k of o.conflictWith) {
      const c = byKey.get(k);
      if (!c || seen.has(`${t.key}|${k}`) || seen.has(`${k}|${t.key}`)) continue;
      seen.add(`${t.key}|${k}`);
      out.push({ title: c.title, with: o.title, date: c.date, startMin: c.startMin, durationMin: c.durationMin });
    }
  }
  return out;
}

/** Ejecuta un cambio en una transacción, lo registra y devuelve los solapes que hayan quedado. */
export async function run(
  userId: string, source: string,
  fn: (rec: Recorder) => Promise<{ summary: string; message?: string; id?: string; check: { key: string; date: string | null }[] }>,
): Promise<CalResult> {
  try {
    const res = await db.transaction(async (tx) => {
      const rec = new Recorder(tx);
      const r = await fn(rec);
      const changeId = await rec.commit(userId, r.summary, source);
      return { ...r, changeId };
    });
    const conflicts = await conflictsFor(userId, res.check);
    return { ok: true, message: res.message ?? res.summary, changeId: res.changeId, id: res.id, conflicts };
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

// ---------- Actividades puntuales y planificables ----------
export async function createActivity(userId: string, input: ActivityInput, source = "usuario"): Promise<CalResult> {
  const p = activityInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const a = p.data;
  return run(userId, source, async (rec) => {
    await checkRefs(rec.tx, userId, a.categoryId, a.subjectId, a.goalId);
    const [row] = await rec.tx.insert(activities).values({
      ...a, userId, startMin: a.allDay ? null : a.startMin, endDate: a.allDay ? a.endDate : null,
    }).returning();
    rec.created("activities", { id: row.id });
    const where = row.allDay ? ` el ${when(row.date!, null)}` : row.date ? ` el ${when(row.date, row.startMin)}` : " en «Por planificar»";
    return { summary: `Creada «${row.title}»${where}`, id: row.id, check: [{ key: row.id, date: row.allDay ? null : row.date }] };
  });
}

/** Cambios parciales: sin valores por defecto, para no pisar lo que no se envía. */
export const activityPatch = z.object(activityFields).partial();
export type ActivityPatch = z.input<typeof activityPatch>;

export async function updateActivity(userId: string, id: string, patch: ActivityPatch, source = "usuario"): Promise<CalResult> {
  const pp = activityPatch.safeParse(patch);
  if (!pp.success) return fail(pp.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const cur = await ownActivity(rec.tx, userId, id);
    const next = { ...cur, ...Object.fromEntries(Object.entries(pp.data).filter(([, v]) => v !== undefined)) } as ActivityData & typeof cur;
    const err = checkActivity(next);
    if (err) throw new UserError(err);
    await checkRefs(rec.tx, userId, pp.data.categoryId, pp.data.subjectId, pp.data.goalId);
    await rec.before("activities", { id });
    const [row] = await rec.tx.update(activities).set({
      title: next.title, categoryId: next.categoryId, subjectId: next.subjectId, kind: next.kind,
      date: next.date, startMin: next.allDay ? null : next.startMin, durationMin: next.durationMin,
      allDay: next.allDay, endDate: next.allDay ? next.endDate : null, priority: next.priority,
      dueDate: next.dueDate, notes: next.notes, goalId: next.goalId,
    }).where(eq(activities.id, id)).returning();
    // Festivo movido, alargado o cambiado de categoría: las clases canceladas siguen a sus días.
    const festId = (await rec.tx.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "festivo"))))[0]?.id;
    const isFest = (x: typeof cur) => x.allDay && !!x.date && x.categoryId === festId;
    if ((isFest(cur) || isFest(row)) && (cur.date !== row.date || cur.endDate !== row.endDate || cur.categoryId !== row.categoryId || cur.allDay !== row.allDay)) {
      const days = [...(isFest(cur) ? holidayDays(cur.date!, cur.endDate) : []), ...(isFest(row) ? holidayDays(row.date!, row.endDate) : [])];
      await restoreClassesOn(rec.tx, userId, days, rec);
      await reapplyHolidays(rec.tx, userId, days, rec);
    }
    const moved = cur.date !== row.date || cur.startMin !== row.startMin;
    const summary = !moved ? `Editada «${row.title}»`
      : row.date ? `Movida «${row.title}» al ${when(row.date, row.allDay ? null : row.startMin)}`
        : `«${row.title}» devuelta a «Por planificar»`;
    return { summary, id, check: [{ key: id, date: row.allDay ? null : row.date }] };
  });
}

export async function deleteActivity(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const a = await ownActivity(rec.tx, userId, id);
    // Al borrar un festivo se recuperan las clases que había cancelado.
    let restored = 0;
    const fest = a.allDay && a.date && (await categoryKey(rec.tx, a.categoryId)) === "festivo";
    const days = fest ? holidayDays(a.date!, a.endDate) : [];
    if (fest) restored = await restoreClassesOn(rec.tx, userId, days, rec);
    // Las tareas ligadas no se borran: se quedan sin actividad (y se recuperan al deshacer).
    const linked = await rec.tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.activityId, id));
    for (const t of linked) await rec.before("tasks", { id: t.id });
    await rec.before("activities", { id });
    await rec.tx.delete(activities).where(eq(activities.id, id));
    if (fest) restored -= await reapplyHolidays(rec.tx, userId, days, rec); // otro festivo que cubra esos días
    const extra = restored ? ` y recuperadas ${restored === 1 ? "1 clase" : `${restored} clases`}` : "";
    return { summary: `Eliminada «${a.title}»${extra}`, check: [] };
  });
}

// ---------- Series recurrentes ----------
export async function createSeries(userId: string, input: SeriesInput, source = "usuario"): Promise<CalResult> {
  const p = seriesInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const s = p.data;
  return run(userId, source, async (rec) => {
    await checkRefs(rec.tx, userId, s.categoryId, s.subjectId);
    const [row] = await rec.tx.insert(recurringSeries).values({ ...s, userId }).returning();
    rec.created("recurringSeries", { id: row.id });
    // Una clase nueva tampoco hay los días que ya están marcados como festivo.
    const offs = await cancelClassesOn(rec.tx, userId, await holidayMap(rec.tx, userId), { rec, seriesIds: [row.id] });
    const days = s.weekdays.map((d) => ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"][d]);
    const first = firstOccurrence(row);
    const note = offs ? ` (sin clase en ${offs === 1 ? "1 festivo" : `${offs} festivos`})` : "";
    return {
      summary: `Creada «${row.title}»: ${days.join(", ")} a las ${formatMinutes(row.startMin)}${note}`,
      id: row.id, check: first ? [{ key: `${row.id}@${first}`, date: first }] : [],
    };
  });
}

function firstOccurrence(s: { weekdays: number[]; startsOn: string; endsOn: string | null }) {
  for (let i = 0, d = s.startsOn; i < 7; i++, d = addDays(d, 1)) if (seriesOccursOn(s, d)) return d;
  return null;
}

/**
 * Cambia una ocurrencia de una serie.
 * - scope "one": solo ese día (se guarda una excepción; la serie no cambia).
 * - scope "future": ese día y los siguientes (la serie se parte en dos; lo anterior no cambia).
 */
export async function editOccurrence(
  userId: string,
  input: { seriesId: string; originalDate: string; scope: "one" | "future"; changes: OccurrenceChanges },
  source = "usuario",
): Promise<CalResult> {
  const pc = occurrenceChanges.safeParse(input.changes);
  if (!pc.success) return fail(pc.error.issues[0].message);
  if (!isISODate(input.originalDate)) return fail("Fecha no válida.");
  const c = pc.data;
  return run(userId, source, async (rec) => {
    const s = await ownSeries(rec.tx, userId, input.seriesId);
    const od = input.originalDate;
    if (!seriesOccursOn(s, od)) throw new UserError("Esa actividad no se repite ese día.");
    const exc = await exceptionFor(rec.tx, s.id, od);
    if (exc?.kind === "cancel") throw new UserError("Ese día está cancelado. Restáuralo antes de cambiarlo.");
    await checkRefs(rec.tx, userId, c.categoryId, c.subjectId);

    if (input.scope === "one") {
      if (c.categoryId !== undefined || c.subjectId !== undefined || c.weekdays || c.endsOn !== undefined || c.locked !== undefined || c.notes !== undefined) {
        throw new UserError("La categoría, la asignatura, los días y las notas se cambian para la serie: elige «Este y los siguientes».");
      }
      const t = c.title ?? exc?.newTitle ?? s.title;
      const d = c.date ?? exc?.newDate ?? od;
      const st = c.startMin ?? exc?.newStartMin ?? s.startMin;
      const du = c.durationMin ?? exc?.newDurationMin ?? s.durationMin;
      if (st + du > 28 * 60) throw new UserError("La actividad no puede terminar después de las 04:00 del día siguiente.");
      const values = {
        newTitle: t !== s.title ? t : null, newDate: d !== od ? d : null,
        newStartMin: st !== s.startMin ? st : null, newDurationMin: du !== s.durationMin ? du : null,
      };
      const isDefault = Object.values(values).every((v) => v == null);
      if (exc) {
        await rec.before("seriesExceptions", { id: exc.id });
        if (isDefault) await rec.tx.delete(seriesExceptions).where(eq(seriesExceptions.id, exc.id));
        else await rec.tx.update(seriesExceptions).set({ ...values, kind: "modify" }).where(eq(seriesExceptions.id, exc.id));
      } else if (!isDefault) {
        const [row] = await rec.tx.insert(seriesExceptions).values({ seriesId: s.id, originalDate: od, kind: "modify", ...values }).returning({ id: seriesExceptions.id });
        rec.created("seriesExceptions", { id: row.id });
      }
      return { summary: `Cambiada «${t}» solo el ${when(od, null)}`, check: [{ key: `${s.id}@${od}`, date: d }] };
    }

    // ---- Este y los siguientes ----
    const newDate = c.date ?? od;
    const shift = Math.round((Date.parse(newDate) - Date.parse(od)) / 86400000);
    if (Math.abs(shift) > 6) throw new UserError("Para cambiar toda la serie, mueve la actividad dentro de la misma semana o cambia sus días.");
    let weekdays = c.weekdays ? [...new Set(c.weekdays)].sort() : [...s.weekdays];
    if (shift !== 0 && !c.weekdays) weekdays = [...new Set(weekdays.map((w) => (w === weekday(od) ? weekday(newDate) : w)))].sort();
    const split = newDate < od ? newDate : od;
    const rule = {
      title: c.title ?? s.title, categoryId: c.categoryId ?? s.categoryId,
      subjectId: c.subjectId !== undefined ? c.subjectId : s.subjectId, weekdays,
      startMin: c.startMin ?? s.startMin, durationMin: c.durationMin ?? s.durationMin,
      endsOn: c.endsOn !== undefined ? c.endsOn : s.endsOn, locked: c.locked ?? s.locked,
      notes: c.notes !== undefined ? c.notes : s.notes,
    };
    if (rule.startMin + rule.durationMin > 28 * 60) throw new UserError("La actividad no puede terminar después de las 04:00 del día siguiente.");
    if (rule.endsOn && rule.endsOn < split) throw new UserError("La fecha de fin no puede ser anterior a este día.");

    const inPlace = split <= s.startsOn;
    let targetId = s.id;
    await rec.before("recurringSeries", { id: s.id });
    if (inPlace) {
      await rec.tx.update(recurringSeries).set({ ...rule, startsOn: split < s.startsOn ? split : s.startsOn }).where(eq(recurringSeries.id, s.id));
    } else {
      await rec.tx.update(recurringSeries).set({ endsOn: addDays(split, -1) }).where(eq(recurringSeries.id, s.id));
      const [n] = await rec.tx.insert(recurringSeries).values({ ...rule, userId, startsOn: split, isDemo: s.isDemo, sportId: s.sportId, routineId: s.routineId }).returning({ id: recurringSeries.id });
      rec.created("recurringSeries", { id: n.id });
      targetId = n.id;
    }
    // Excepciones y completados desde ese día: pasan a la serie nueva, salvo los de días que ya no se repiten
    // y el cambio puntual de este mismo día (el cambio de ahora lo sustituye).
    const keep = (d: string) => weekdays.includes(weekday(d)) && d !== od;
    const excs = await rec.tx.select().from(seriesExceptions).where(and(eq(seriesExceptions.seriesId, s.id), gte(seriesExceptions.originalDate, split)));
    for (const e of excs) {
      if (inPlace && keep(e.originalDate)) continue;
      await rec.before("seriesExceptions", { id: e.id });
      if (keep(e.originalDate)) await rec.tx.update(seriesExceptions).set({ seriesId: targetId }).where(eq(seriesExceptions.id, e.id));
      else await rec.tx.delete(seriesExceptions).where(eq(seriesExceptions.id, e.id));
    }
    const comps = await rec.tx.select().from(seriesCompletions).where(and(eq(seriesCompletions.seriesId, s.id), gte(seriesCompletions.originalDate, split)));
    for (const cp of comps) {
      const stays = weekdays.includes(weekday(cp.originalDate));
      if (inPlace && stays) continue;
      await rec.before("seriesCompletions", { seriesId: s.id, originalDate: cp.originalDate });
      await rec.tx.delete(seriesCompletions).where(and(eq(seriesCompletions.seriesId, s.id), eq(seriesCompletions.originalDate, cp.originalDate)));
      if (stays) {
        await rec.tx.insert(seriesCompletions).values({ seriesId: targetId, originalDate: cp.originalDate });
        rec.created("seriesCompletions", { seriesId: targetId, originalDate: cp.originalDate });
      }
    }
    // Si ahora cae en días nuevos que son festivo (o pasa a ser una clase), esos días no hay clase.
    await cancelClassesOn(rec.tx, userId, await holidayMap(rec.tx, userId), { rec, seriesIds: [targetId] });
    const firstNew = firstOccurrence({ weekdays, startsOn: split, endsOn: rule.endsOn });
    return {
      summary: `Cambiada «${rule.title}» desde el ${when(split, null)} en adelante`,
      id: targetId, check: firstNew ? [{ key: `${targetId}@${firstNew}`, date: firstNew }] : [],
    };
  });
}

/** Cancela un solo día de una serie (excepción). La serie sigue igual el resto de días. */
export async function cancelOccurrence(userId: string, seriesId: string, originalDate: string, reason: string | null = null, source = "usuario"): Promise<CalResult> {
  if (!isISODate(originalDate)) return fail("Fecha no válida.");
  return run(userId, source, async (rec) => {
    const s = await ownSeries(rec.tx, userId, seriesId);
    if (!seriesOccursOn(s, originalDate)) throw new UserError("Esa actividad no se repite ese día.");
    await cancelIn(rec, s.id, originalDate, reason?.slice(0, 300) ?? null);
    return { summary: `Cancelada «${s.title}» del ${when(originalDate, null)}`, message: `Cancelada «${s.title}» solo el ${when(originalDate, null)}. El resto de semanas sigue igual.`, check: [] };
  });
}

async function cancelIn(rec: Recorder, seriesId: string, originalDate: string, reason: string | null) {
  const exc = await exceptionFor(rec.tx, seriesId, originalDate);
  if (exc) {
    await rec.before("seriesExceptions", { id: exc.id });
    await rec.tx.update(seriesExceptions).set({ kind: "cancel", reason, newDate: null, newStartMin: null, newDurationMin: null, newTitle: null }).where(eq(seriesExceptions.id, exc.id));
  } else {
    const [row] = await rec.tx.insert(seriesExceptions).values({ seriesId, originalDate, kind: "cancel", reason }).returning({ id: seriesExceptions.id });
    rec.created("seriesExceptions", { id: row.id });
  }
}

/** Devuelve un día de una serie a su estado normal (quita la cancelación o el cambio puntual). */
export async function restoreOccurrence(userId: string, seriesId: string, originalDate: string, source = "usuario"): Promise<CalResult> {
  if (!isISODate(originalDate)) return fail("Fecha no válida.");
  return run(userId, source, async (rec) => {
    const s = await ownSeries(rec.tx, userId, seriesId);
    const exc = await exceptionFor(rec.tx, s.id, originalDate);
    if (!exc) throw new UserError("Ese día ya está como el resto de la serie.");
    await rec.before("seriesExceptions", { id: exc.id });
    await rec.tx.delete(seriesExceptions).where(eq(seriesExceptions.id, exc.id));
    return { summary: `Restaurada «${s.title}» del ${when(originalDate, null)}`, check: [{ key: `${s.id}@${originalDate}`, date: originalDate }] };
  });
}

/**
 * Elimina una serie desde una fecha (lo anterior se conserva).
 * Sin fecha, o desde su primer día, la elimina entera. La interfaz pide confirmación antes.
 */
export async function deleteSeries(userId: string, seriesId: string, fromDate: string | null, source = "usuario"): Promise<CalResult> {
  if (fromDate && !isISODate(fromDate)) return fail("Fecha no válida.");
  return run(userId, source, async (rec) => {
    const s = await ownSeries(rec.tx, userId, seriesId);
    const whole = !fromDate || fromDate <= s.startsOn;
    const since = whole ? s.startsOn : fromDate!;
    const excs = await rec.tx.select({ id: seriesExceptions.id }).from(seriesExceptions)
      .where(whole ? eq(seriesExceptions.seriesId, s.id) : and(eq(seriesExceptions.seriesId, s.id), gte(seriesExceptions.originalDate, since)));
    for (const e of excs) {
      await rec.before("seriesExceptions", { id: e.id });
      await rec.tx.delete(seriesExceptions).where(eq(seriesExceptions.id, e.id));
    }
    const comps = await rec.tx.select().from(seriesCompletions)
      .where(whole ? eq(seriesCompletions.seriesId, s.id) : and(eq(seriesCompletions.seriesId, s.id), gte(seriesCompletions.originalDate, since)));
    for (const cp of comps) {
      await rec.before("seriesCompletions", { seriesId: s.id, originalDate: cp.originalDate });
      await rec.tx.delete(seriesCompletions).where(and(eq(seriesCompletions.seriesId, s.id), eq(seriesCompletions.originalDate, cp.originalDate)));
    }
    await rec.before("recurringSeries", { id: s.id });
    if (whole) await rec.tx.delete(recurringSeries).where(eq(recurringSeries.id, s.id));
    else await rec.tx.update(recurringSeries).set({ endsOn: addDays(since, -1) }).where(eq(recurringSeries.id, s.id));
    return { summary: whole ? `Eliminada la serie «${s.title}»` : `Eliminada «${s.title}» desde el ${when(since, null)}`, check: [] };
  });
}

/**
 * Marca un día como festivo: cancela SOLO las clases de ese día y añade «Festivo» como día completo.
 * El horario escolar sigue igual el resto de semanas.
 */
export async function markHoliday(userId: string, date: string, name?: string | null, source = "usuario"): Promise<CalResult> {
  if (!isISODate(date)) return fail("Fecha no válida.");
  const label = (name ?? "").trim().slice(0, 100) || "Festivo";
  return run(userId, source, async (rec) => {
    const [fest] = await rec.tx.select().from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "festivo")));
    const [school] = await rec.tx.select().from(categories).where(and(eq(categories.userId, userId), eq(categories.key, "colegio")));
    if (!fest) throw new UserError("Falta la categoría «Festivo».");
    const existing = await rec.tx.select({ id: activities.id }).from(activities)
      .where(and(eq(activities.userId, userId), eq(activities.categoryId, fest.id), eq(activities.date, date)));
    if (existing.length) throw new UserError("Ese día ya está marcado como festivo.");
    const n = school ? await cancelClassesOn(rec.tx, userId, new Map([[date, label]]), { rec }) : 0;
    const [row] = await rec.tx.insert(activities).values({ userId, title: label, categoryId: fest.id, kind: "puntual", date, allDay: true, durationMin: 60 }).returning();
    rec.created("activities", { id: row.id });
    const classes = n === 1 ? "1 clase" : `${n} clases`;
    return {
      summary: n ? `Festivo el ${when(date, null)}: canceladas ${classes}` : `Festivo el ${when(date, null)}`,
      message: n ? `${longDate(date)} marcado como festivo. Canceladas ${classes} solo ese día; el horario escolar sigue igual el resto de semanas.` : `${longDate(date)} marcado como festivo. No había clases ese día.`,
      id: row.id, check: [],
    };
  });
}

/** Marca como hecha (o pendiente) una actividad o un día de una serie. Las clases no se marcan. */
export async function setDone(userId: string, key: string, done: boolean, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    if (key.includes("@")) {
      const [sid, od] = key.split("@");
      if (!isISODate(od)) throw new UserError("Fecha no válida.");
      const s = await ownSeries(rec.tx, userId, sid);
      if (s.locked || (await categoryKey(rec.tx, s.categoryId)) === "colegio") throw new UserError("Las clases del horario no se marcan como hechas.");
      if (!seriesOccursOn(s, od)) throw new UserError("Esa actividad no se repite ese día.");
      const ck = { seriesId: s.id, originalDate: od };
      await rec.before("seriesCompletions", ck);
      if (done) await rec.tx.insert(seriesCompletions).values(ck).onConflictDoNothing();
      else await rec.tx.delete(seriesCompletions).where(and(eq(seriesCompletions.seriesId, s.id), eq(seriesCompletions.originalDate, od)));
      return { summary: `«${s.title}» del ${when(od, null)} ${done ? "marcada como hecha" : "marcada como pendiente"}`, check: [] };
    }
    const a = await ownActivity(rec.tx, userId, key);
    await rec.before("activities", { id: a.id });
    await rec.tx.update(activities).set({ done }).where(eq(activities.id, a.id));
    return { summary: `«${a.title}» ${done ? "marcada como hecha" : "marcada como pendiente"}`, check: [] };
  });
}

/** Coloca en el calendario las actividades de un plan aceptado (todas o ninguna). */
export async function applyPlan(
  userId: string, placements: { activityId: string; date: string; startMin: number; durationMin?: number }[], source = "usuario",
): Promise<CalResult> {
  const p = z.array(z.object({ activityId: z.uuid(), date: isoDate, startMin: minutes, durationMin: duration.optional() })).min(1, "El plan está vacío.").max(200).safeParse(placements);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const ids = p.data.map((x) => x.activityId);
    const rows = await rec.tx.select().from(activities).where(and(eq(activities.userId, userId), inArray(activities.id, ids)));
    if (rows.length !== new Set(ids).size) throw new UserError("Alguna actividad del plan ya no existe. Vuelve a generar el plan.");
    for (const x of p.data) {
      const a = rows.find((r) => r.id === x.activityId)!;
      if (a.kind !== "planificable") throw new UserError(`«${a.title}» no es planificable.`);
      const du = x.durationMin ?? a.durationMin;
      if (x.startMin + du > 28 * 60) throw new UserError(`«${a.title}» terminaría después de las 04:00.`);
      await rec.before("activities", { id: a.id });
      await rec.tx.update(activities).set({ date: x.date, startMin: x.startMin, durationMin: du }).where(eq(activities.id, a.id));
    }
    const n = p.data.length;
    return { summary: `Plan aceptado: ${n === 1 ? "1 actividad colocada" : `${n} actividades colocadas`}`, check: p.data.map((x) => ({ key: x.activityId, date: x.date })) };
  });
}
