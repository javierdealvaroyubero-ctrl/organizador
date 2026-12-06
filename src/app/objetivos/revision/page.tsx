import { and, eq, lte, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCategories, getOccurrences, getUserId } from "@/lib/data";
import { addDays, isISODate, startOfWeek, todayISO } from "@/lib/dates";
import { goalsWithProgress } from "@/lib/goal-data";
import { Page } from "@/components/PageHeader";
import { ReviewClient } from "@/components/goals/ReviewClient";

export const dynamic = "force-dynamic";

/** Revisión semanal: qué se ha cumplido, qué no y qué hacer con ello; tareas pendientes; estadísticas y notas. */
export default async function RevisionPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const week = startOfWeek(sp.semana && isISODate(sp.semana) ? sp.semana : today);
  const end = addDays(week, 6);
  const userId = await getUserId();
  const { tasks, goalReviews } = schema;
  const [{ picked }, occ, cats, pendingTasks, doneTasks, review] = await Promise.all([
    goalsWithProgress(userId, (g) => g.level === "semanal" ? g.periodStart === week : g.level === "diario" ? g.periodStart >= week && g.periodStart <= end : false),
    getOccurrences(userId, week, end),
    getCategories(userId),
    db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.done, false), isNotNull(tasks.dueDate), lte(tasks.dueDate, end))).orderBy(tasks.dueDate),
    db.$count(tasks, and(eq(tasks.userId, userId), eq(tasks.done, true),
      sql`(${tasks.doneAt} at time zone 'Europe/Madrid')::date between ${week} and ${end}`)),
    db.select().from(goalReviews).where(and(eq(goalReviews.userId, userId), eq(goalReviews.weekStart, week))),
  ]);
  const key = (k: string) => cats.find((c) => c.key === k)?.id;
  const done = occ.filter((o) => o.done && !o.cancelled);
  const studyMin = done.filter((o) => o.categoryId === key("estudio")).reduce((a, o) => a + o.durationMin, 0);
  const trainings = done.filter((o) => o.categoryId === key("entreno")).length;
  const missed = occ.filter((o) => !o.done && !o.cancelled && !o.locked && o.categoryId !== key("colegio") && o.date < today).length;

  return (
    <Page>
      <ReviewClient week={week} today={today} goals={picked}
        stats={{ tasksDone: doneTasks, studyMin, trainings, activitiesDone: done.filter((o) => !o.locked && o.categoryId !== key("colegio")).length, missed }}
        pendingTasks={pendingTasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority, done: t.done, dueDate: t.dueDate }))}
        notes={review[0]?.notes ?? ""} />
    </Page>
  );
}
