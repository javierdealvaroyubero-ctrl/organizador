import "server-only";
import { and, asc, eq, gte, lte, inArray, desc, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { DEFAULT_AVAILABILITY, DEFAULT_CATEGORIES } from "./defaults";
import { expandAllDay, expandOccurrences } from "./occurrences";

const { users, preferences, availability, categories, subjects, recurringSeries, seriesExceptions, seriesCompletions, activities, tasks } = schema;

async function createUser(authId: string | null): Promise<string> {
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ authId }).returning({ id: users.id });
    await tx.insert(preferences).values({ userId: u.id });
    await tx.insert(categories).values(DEFAULT_CATEGORIES.map((c, i) => ({ ...c, userId: u.id, sortOrder: i })));
    await tx.insert(availability).values(DEFAULT_AVAILABILITY.map((a) => ({ ...a, userId: u.id })));
    return u.id;
  });
}

/**
 * Usuario actual.
 * - En local (sin Supabase): un único usuario que se crea automáticamente la primera vez.
 * - Publicada: el de la sesión iniciada. La app es de una sola persona: otra cuenta no tiene acceso.
 */
export async function getUserId(): Promise<string> {
  const { authEnabled, isOwner } = await import("./supabase/config");
  if (!authEnabled()) {
    const existing = await db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt)).limit(1);
    return existing[0]?.id ?? createUser(null);
  }
  const { currentAuthUser } = await import("./supabase/server");
  const { redirect } = await import("next/navigation");
  const auth = await currentAuthUser();
  if (!auth || !isOwner(auth)) return redirect("/login");
  const [mine] = await db.select({ id: users.id }).from(users).where(eq(users.authId, auth.id));
  if (mine) return mine.id;
  const [owner] = await db.select({ id: users.id }).from(users).where(isNotNull(users.authId)).limit(1);
  if (owner) throw new Error("Esta cuenta no tiene acceso a la app.");
  // Primera vez que entra la dueña o el dueño: si ya había datos sin cuenta (de antes del inicio de sesión), pasan a ser suyos.
  const [legacy] = await db.select({ id: users.id }).from(users).where(isNull(users.authId)).orderBy(asc(users.createdAt)).limit(1);
  if (legacy) {
    await db.update(users).set({ authId: auth.id }).where(eq(users.id, legacy.id));
    return legacy.id;
  }
  return createUser(auth.id);
}

/** Si ya existe la cuenta de la app (para saber si falta crearla). Solo con Supabase. */
export async function countAuthAccounts(): Promise<number> {
  const rows = await db.execute<{ n: number }>(sql`select count(*)::int as n from auth.users where raw_app_meta_data->>'organizador' = 'owner'`);
  return Number(rows[0]?.n ?? 0);
}

export async function getPreferences(userId: string) {
  const [p] = await db.select().from(preferences).where(eq(preferences.userId, userId));
  return p;
}

export async function getCategories(userId: string) {
  return db.select().from(categories).where(eq(categories.userId, userId)).orderBy(asc(categories.sortOrder));
}

export async function getSubjects(userId: string) {
  return db.select().from(subjects).where(eq(subjects.userId, userId)).orderBy(asc(subjects.name));
}

export async function getTasks(userId: string) {
  return db.select().from(tasks).where(eq(tasks.userId, userId)).orderBy(asc(tasks.done), desc(tasks.createdAt));
}

/**
 * Tareas de Inicio: pendientes para hoy, atrasadas o sin fecha, y las completadas hoy.
 * Las completadas de otros días no se muestran (siguen en la base de datos para las estadísticas).
 */
export async function getHomeTasks(userId: string, today: string) {
  return db.select().from(tasks).where(and(eq(tasks.userId, userId), sql`(
    (${tasks.done} = false and (${tasks.dueDate} is null or ${tasks.dueDate} <= ${today}))
    or (${tasks.done} = true and coalesce((${tasks.doneAt} at time zone 'Europe/Madrid')::date, ${tasks.dueDate}) = ${today})
  )`)).orderBy(asc(tasks.done), asc(tasks.priority), asc(tasks.dueDate), desc(tasks.createdAt));
}

export async function getOccurrences(userId: string, from: string, to: string) {
  const series = await db.select().from(recurringSeries).where(eq(recurringSeries.userId, userId));
  const ids = series.map((s) => s.id);
  const [exc, comp, acts] = await Promise.all([
    ids.length ? db.select().from(seriesExceptions).where(inArray(seriesExceptions.seriesId, ids)) : [],
    ids.length ? db.select().from(seriesCompletions).where(and(inArray(seriesCompletions.seriesId, ids), gte(seriesCompletions.originalDate, from), lte(seriesCompletions.originalDate, to))) : [],
    db.select().from(activities).where(and(eq(activities.userId, userId), gte(activities.date, from), lte(activities.date, to))),
  ]);
  return expandOccurrences(from, to, series, exc, acts, new Set(comp.map((c) => `${c.seriesId}@${c.originalDate}`)));
}

/** Días completos (viajes, festivos) que tocan el rango, aunque empiecen antes. */
export async function getAllDay(userId: string, from: string, to: string) {
  const rows = await db.select().from(activities).where(and(
    eq(activities.userId, userId), eq(activities.allDay, true), lte(activities.date, to),
    sql`coalesce(${activities.endDate}, ${activities.date}) >= ${from}`,
  ));
  return expandAllDay(from, to, rows);
}

/** Actividades planificables que aún no tienen día ni hora («Por planificar»). */
export async function getBacklog(userId: string) {
  return db.select().from(activities).where(and(
    eq(activities.userId, userId), eq(activities.kind, "planificable"), isNull(activities.date), eq(activities.done, false),
  )).orderBy(asc(activities.dueDate), asc(activities.createdAt));
}

export async function getAvailability(userId: string) {
  return db.select().from(availability).where(eq(availability.userId, userId)).orderBy(asc(availability.weekday), asc(availability.startMin));
}

/** Tareas visibles en un rango: con fecha límite dentro o ligadas a actividades del rango. */
export async function getTasksForActivities(userId: string, activityIds: string[]) {
  if (!activityIds.length) return [];
  return db.select().from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.activityId, activityIds))).orderBy(asc(tasks.done), asc(tasks.createdAt));
}

/** Exámenes, viajes y festivos del rango (para las vistas de mes y año). */
export async function getMarkers(userId: string, from: string, to: string) {
  const cats = await getCategories(userId);
  const kinds = new Map(cats.filter((c) => ["examen", "viaje", "festivo"].includes(c.key)).map((c) => [c.id, c.key as "examen" | "viaje" | "festivo"]));
  if (!kinds.size) return [];
  const rows = await db.select().from(activities).where(and(
    eq(activities.userId, userId), inArray(activities.categoryId, [...kinds.keys()]), lte(activities.date, to),
    sql`coalesce(${activities.endDate}, ${activities.date}) >= ${from}`,
  )).orderBy(asc(activities.date));
  return rows.map((a) => ({ id: a.id, title: a.title, date: a.date!, endDate: a.endDate ?? a.date!, kind: kinds.get(a.categoryId)! }));
}

/** Tareas de un día: con esa fecha límite o ligadas a actividades de ese día. */
export async function getDayTasks(userId: string, date: string, activityIds: string[]) {
  const rows = await db.select().from(tasks).where(and(eq(tasks.userId, userId),
    activityIds.length ? sql`(${tasks.dueDate} = ${date} or ${inArray(tasks.activityId, activityIds)})` : eq(tasks.dueDate, date),
  )).orderBy(asc(tasks.done), asc(tasks.createdAt));
  return rows;
}

export async function getSeriesInfo(userId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select({ id: recurringSeries.id, weekdays: recurringSeries.weekdays, startsOn: recurringSeries.startsOn, endsOn: recurringSeries.endsOn, notes: recurringSeries.notes })
    .from(recurringSeries).where(and(eq(recurringSeries.userId, userId), inArray(recurringSeries.id, ids)));
}

export async function getActivityMeta(userId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select({ id: activities.id, notes: activities.notes, priority: activities.priority, dueDate: activities.dueDate, goalId: activities.goalId })
    .from(activities).where(and(eq(activities.userId, userId), inArray(activities.id, ids)));
}

export async function countDemo(userId: string) {
  const [s, a, t, sj] = await Promise.all([
    db.$count(recurringSeries, and(eq(recurringSeries.userId, userId), eq(recurringSeries.isDemo, true))),
    db.$count(activities, and(eq(activities.userId, userId), eq(activities.isDemo, true))),
    db.$count(tasks, and(eq(tasks.userId, userId), eq(tasks.isDemo, true))),
    db.$count(subjects, and(eq(subjects.userId, userId), eq(subjects.isDemo, true))),
  ]);
  return s + a + t + sj;
}
