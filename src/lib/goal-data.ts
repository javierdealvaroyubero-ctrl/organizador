import "server-only";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { getOccurrences } from "./data";
import { computeProgress, periodEndOf, type GoalFacts, type GoalProgress } from "./goals";

const { goals, tasks, activities } = schema;

export type Goal = typeof goals.$inferSelect;
export type GoalWithProgress = Omit<Goal, "createdAt" | "userId" | "isDemo"> & { progress: GoalProgress; periodEnd: string };

/** Hechos reales entre dos fechas: actividades completadas y tareas ligadas a objetivos. */
export async function loadGoalFacts(userId: string, from: string, to: string): Promise<GoalFacts> {
  const [occ, linkedTasks, linkedActs] = await Promise.all([
    getOccurrences(userId, from, to),
    db.select({ goalId: tasks.goalId, done: tasks.done }).from(tasks).where(and(eq(tasks.userId, userId), isNotNull(tasks.goalId))),
    db.select({ id: activities.id, goalId: activities.goalId }).from(activities).where(and(eq(activities.userId, userId), isNotNull(activities.goalId))),
  ]);
  const goalOf = new Map(linkedActs.map((a) => [a.id, a.goalId]));
  const extra = await loadExtraSessions();
  return {
    completed: occ.filter((o) => o.done && !o.cancelled).map((o) => ({
      date: o.date, durationMin: o.durationMin, categoryId: o.categoryId, subjectId: o.subjectId,
      goalId: o.source === "activity" ? goalOf.get(o.key) ?? null : null,
    })),
    tasks: linkedTasks.map((t) => ({ goalId: t.goalId!, done: t.done })),
    extraSessions: extra,
  };
}

/** Entrenamientos registrados que no están en el calendario (sesiones sueltas de la sección Entrenamientos). */
async function loadExtraSessions(): Promise<NonNullable<GoalFacts["extraSessions"]>> {
  return [];
}

export async function getAllGoals(userId: string) {
  return db.select().from(goals).where(eq(goals.userId, userId)).orderBy(asc(goals.periodStart), asc(goals.createdAt));
}

/**
 * Objetivos elegidos con su progreso real. Para calcularlo bien se cargan también sus objetivos
 * superiores y todos los más pequeños de cada uno (el progreso de un padre depende de todos sus hijos).
 */
export async function goalsWithProgress(userId: string, pick: (g: Goal) => boolean): Promise<{ all: GoalWithProgress[]; picked: GoalWithProgress[] }> {
  const all = await getAllGoals(userId);
  const byId = new Map(all.map((g) => [g.id, g]));
  const kids = new Map<string, Goal[]>();
  for (const g of all) if (g.parentId) kids.set(g.parentId, [...(kids.get(g.parentId) ?? []), g]);
  const picked = all.filter(pick);
  const needed = new Set<string>();
  const addTree = (id: string) => {
    if (needed.has(id)) return;
    needed.add(id);
    for (const k of kids.get(id) ?? []) addTree(k.id);
  };
  for (const g of picked) {
    let top = g;
    for (let i = 0; i < 6 && top.parentId && byId.has(top.parentId); i++) top = byId.get(top.parentId)!;
    addTree(top.id);
    addTree(g.id);
  }
  const set = all.filter((g) => needed.has(g.id));
  if (!set.length) return { all: [], picked: [] };
  const from = set.reduce((m, g) => (g.periodStart < m ? g.periodStart : m), set[0].periodStart);
  const to = set.reduce((m, g) => { const e = periodEndOf(g.level, g.periodStart); return e > m ? e : m; }, from);
  const facts = await loadGoalFacts(userId, from, to);
  const progress = computeProgress(set, facts);
  const view = (g: Goal): GoalWithProgress => {
    const rest = { ...g } as Partial<Goal>;
    delete rest.createdAt; delete rest.userId; delete rest.isDemo;
    return { ...(rest as Omit<Goal, "createdAt" | "userId" | "isDemo">), progress: progress.get(g.id)!, periodEnd: periodEndOf(g.level, g.periodStart) };
  };
  const out = set.map(view);
  const pickedIds = new Set(picked.map((g) => g.id));
  return { all: out, picked: out.filter((g) => pickedIds.has(g.id)) };
}

/** Tareas y actividades ligadas a unos objetivos (para el panel de detalles). */
export async function getGoalLinks(userId: string, goalIds: string[]) {
  if (!goalIds.length) return { tasks: [], activities: [] };
  const [t, a] = await Promise.all([
    db.select({ id: tasks.id, title: tasks.title, priority: tasks.priority, done: tasks.done, dueDate: tasks.dueDate, goalId: tasks.goalId, activityId: tasks.activityId })
      .from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.goalId, goalIds))).orderBy(asc(tasks.done), asc(tasks.createdAt)),
    db.select({ id: activities.id, title: activities.title, date: activities.date, startMin: activities.startMin, durationMin: activities.durationMin, done: activities.done, goalId: activities.goalId })
      .from(activities).where(and(eq(activities.userId, userId), inArray(activities.goalId, goalIds))).orderBy(asc(activities.date)),
  ]);
  return { tasks: t, activities: a };
}
