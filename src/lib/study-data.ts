import "server-only";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, startOfWeek } from "./dates";
import { getCategories, getOccurrences } from "./data";
import { goalsWithProgress } from "./goal-data";

const { subjects, topics, examTopics, activities, materials, studyItems, tasks, recurringSeries } = schema;

/** Exámenes (actividades de la categoría «Examen») con su temario. */
export async function getExams(userId: string, opts: { subjectId?: string; from?: string } = {}) {
  const cats = await getCategories(userId);
  const examCat = cats.find((c) => c.key === "examen")?.id;
  if (!examCat) return [];
  const rows = await db.select().from(activities).where(and(
    eq(activities.userId, userId), eq(activities.categoryId, examCat),
    ...(opts.subjectId ? [eq(activities.subjectId, opts.subjectId)] : []),
    ...(opts.from ? [gte(activities.date, opts.from)] : []),
  )).orderBy(asc(activities.date), asc(activities.startMin));
  const links = rows.length ? await db.select({ activityId: examTopics.activityId, topicId: examTopics.topicId, name: topics.name })
    .from(examTopics).innerJoin(topics, eq(topics.id, examTopics.topicId)).where(inArray(examTopics.activityId, rows.map((r) => r.id))) : [];
  return rows.map((r) => ({
    id: r.id, title: r.title, subjectId: r.subjectId, date: r.date!, startMin: r.startMin, durationMin: r.durationMin, notes: r.notes, done: r.done,
    topics: links.filter((l) => l.activityId === r.id).map((l) => ({ id: l.topicId, name: l.name })),
  }));
}
export type ExamView = Awaited<ReturnType<typeof getExams>>[number];

export async function getSubjectsOverview(userId: string, today: string) {
  const [subs, cats, exams] = await Promise.all([
    db.select().from(subjects).where(eq(subjects.userId, userId)).orderBy(asc(subjects.name)),
    getCategories(userId),
    getExams(userId, { from: today }),
  ]);
  const mon = startOfWeek(today);
  const occ = await getOccurrences(userId, mon, addDays(mon, 6));
  const study = cats.find((c) => c.key === "estudio")?.id;
  const counts = subs.length ? await db.select({ subjectId: materials.subjectId, n: sql<number>`count(*)::int` }).from(materials)
    .where(and(eq(materials.userId, userId))).groupBy(materials.subjectId) : [];
  const topicCounts = subs.length ? await db.select({ subjectId: topics.subjectId, n: sql<number>`count(*)::int` }).from(topics)
    .where(eq(topics.userId, userId)).groupBy(topics.subjectId) : [];
  return {
    subjects: subs.map((s) => ({
      id: s.id, name: s.name, color: s.color, teacher: s.teacher,
      materials: counts.find((c) => c.subjectId === s.id)?.n ?? 0,
      topics: topicCounts.find((c) => c.subjectId === s.id)?.n ?? 0,
      nextExam: exams.find((e) => e.subjectId === s.id) ?? null,
      weekStudyMin: occ.filter((o) => o.done && !o.cancelled && o.categoryId === study && o.subjectId === s.id).reduce((a, o) => a + o.durationMin, 0),
    })),
    exams,
  };
}

export async function getSubjectDetail(userId: string, subjectId: string, today: string) {
  const [subject] = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)));
  if (!subject) return null;
  const cats = await getCategories(userId);
  const key = (k: string) => cats.find((c) => c.key === k)?.id;
  const from = addDays(today, -90);
  const [tps, exams, mats, items, subjTasks, classes, occ, goals] = await Promise.all([
    db.select().from(topics).where(eq(topics.subjectId, subjectId)).orderBy(asc(topics.sortOrder), asc(topics.createdAt)),
    getExams(userId, { subjectId }),
    db.select().from(materials).where(eq(materials.subjectId, subjectId)).orderBy(desc(materials.createdAt)),
    db.select({ id: studyItems.id, kind: studyItems.kind, title: studyItems.title, score: studyItems.score, createdAt: studyItems.createdAt, completedAt: studyItems.completedAt, topicIds: studyItems.topicIds })
      .from(studyItems).where(eq(studyItems.subjectId, subjectId)).orderBy(desc(studyItems.createdAt)).limit(100),
    db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.subjectId, subjectId))).orderBy(asc(tasks.done), asc(tasks.dueDate)),
    db.select().from(recurringSeries).where(and(eq(recurringSeries.userId, userId), eq(recurringSeries.subjectId, subjectId), eq(recurringSeries.categoryId, key("colegio") ?? subjectId))),
    getOccurrences(userId, from, today),
    goalsWithProgress(userId, (g) => g.subjectId === subjectId),
  ]);
  const sessions = occ.filter((o) => o.done && !o.cancelled && o.subjectId === subjectId && o.categoryId !== key("colegio") && o.categoryId !== key("examen"))
    .sort((a, b) => (a.date === b.date ? b.startMin - a.startMin : b.date.localeCompare(a.date)));
  return { subject, topics: tps, exams, materials: mats, items, tasks: subjTasks, classes, sessions, goals: goals.picked };
}
