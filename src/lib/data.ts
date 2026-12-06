import "server-only";
import { and, asc, eq, gte, lte, inArray, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { DEFAULT_CATEGORIES } from "./defaults";
import { expandOccurrences } from "./occurrences";

const { users, preferences, categories, subjects, recurringSeries, seriesExceptions, seriesCompletions, activities, tasks } = schema;

/**
 * Usuario actual. Mientras no haya inicio de sesión (se añade al desplegar con Supabase),
 * la aplicación usa un único usuario que se crea automáticamente la primera vez.
 */
export async function getUserId(): Promise<string> {
  const existing = await db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt)).limit(1);
  if (existing[0]) return existing[0].id;
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({}).returning({ id: users.id });
    await tx.insert(preferences).values({ userId: u.id });
    await tx.insert(categories).values(DEFAULT_CATEGORIES.map((c, i) => ({ ...c, userId: u.id, sortOrder: i })));
    return u.id;
  });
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

export async function countDemo(userId: string) {
  const [s, a, t, sj] = await Promise.all([
    db.$count(recurringSeries, and(eq(recurringSeries.userId, userId), eq(recurringSeries.isDemo, true))),
    db.$count(activities, and(eq(activities.userId, userId), eq(activities.isDemo, true))),
    db.$count(tasks, and(eq(tasks.userId, userId), eq(tasks.isDemo, true))),
    db.$count(subjects, and(eq(subjects.userId, userId), eq(subjects.isDemo, true))),
  ]);
  return s + a + t + sj;
}
