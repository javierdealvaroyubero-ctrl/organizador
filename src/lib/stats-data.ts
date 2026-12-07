import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCategories, getOccurrences, getSubjects } from "./data";
import { addDays, MONTHS, parseISO, startOfWeek } from "./dates";
import { goalsWithProgress } from "./goal-data";
import { getSessions, getSports } from "./training-data";
import { nowMinutes } from "@/server/planning";

/**
 * Estadísticas calculadas SOLO con datos reales de la aplicación:
 * actividades marcadas como hechas, tareas completadas, entrenamientos registrados y progreso real de los objetivos.
 */

const WEEKS = 12;
export type WeekPoint = { label: string; value: number; detail?: string };
export type Share = { name: string; color: string; minutes: number };

const shortDay = (iso: string) => { const d = parseISO(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`; };

export async function getStats(userId: string, today: string) {
  const monday = startOfWeek(today);
  const from = addDays(monday, -7 * (WEEKS - 1));
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(from, 7 * i));
  const weekOf = (d: string) => startOfWeek(d);
  const since30 = addDays(today, -29);

  const [occ, cats, subjects, sports, sessions, doneTasks, goals] = await Promise.all([
    getOccurrences(userId, from, addDays(monday, 6)),
    getCategories(userId),
    getSubjects(userId),
    getSports(userId),
    getSessions(userId, { from, to: addDays(monday, 6) }),
    db.select({ day: sql<string>`coalesce((${schema.tasks.doneAt} at time zone 'Europe/Madrid')::date, ${schema.tasks.dueDate})::text` })
      .from(schema.tasks).where(and(eq(schema.tasks.userId, userId), eq(schema.tasks.done, true), gte(sql`coalesce((${schema.tasks.doneAt} at time zone 'Europe/Madrid')::date, ${schema.tasks.dueDate})`, from))),
    goalsWithProgress(userId, (g) => g.periodStart >= addDays(from, -366)),
  ]);
  const catKey = new Map(cats.map((c) => [c.id, c.key]));
  const school = cats.find((c) => c.key === "colegio")?.id;
  const study = cats.find((c) => c.key === "estudio")?.id;
  const done = occ.filter((o) => o.done && !o.cancelled);
  // Lo que se podía completar: ni clases, ni cancelado, ya pasado o de hoy.
  const nowMin = nowMinutes();
  const completable = occ.filter((o) => !o.cancelled && !o.locked && o.categoryId !== school && (o.date < today || (o.date === today && o.startMin + o.durationMin <= nowMin)));

  const perWeek = (pick: (w: string) => number): WeekPoint[] => weeks.map((w) => ({ label: shortDay(w), value: pick(w), detail: `semana del ${shortDay(w)}` }));
  const hours = (min: number) => Math.round((min / 60) * 10) / 10;

  const studyMin = (w: string) => done.filter((o) => o.categoryId === study && weekOf(o.date) === w).reduce((a, o) => a + o.durationMin, 0);
  const tasksIn = (w: string) => doneTasks.filter((t) => t.day && weekOf(t.day) === w).length;
  const trainMin = (w: string) => sessions.filter((s) => weekOf(s.date) === w).reduce((a, s) => a + s.durationMin, 0);
  const trainCount = (w: string) => sessions.filter((s) => weekOf(s.date) === w).length;
  const compliance = (w: string): number | null => {
    const c = completable.filter((o) => weekOf(o.date) === w);
    return c.length ? Math.round((c.filter((o) => o.done).length / c.length) * 100) : null;
  };

  // Objetivos semanales: % cumplidos cada semana (solo semanas con objetivos).
  const weekly = goals.picked.filter((g) => g.level === "semanal");
  const goalWeeks = weeks.map((w) => {
    const gs = weekly.filter((g) => g.periodStart === w);
    const ok = gs.filter((g) => g.progress.achieved).length;
    return { label: shortDay(w), value: gs.length ? Math.round((ok / gs.length) * 100) : 0, detail: gs.length ? `${ok} de ${gs.length} cumplidos` : "sin objetivos", has: gs.length > 0 };
  });

  // Objetivos del periodo actual, por nivel.
  const current = (["diario", "semanal", "mensual", "anual"] as const).map((level) => {
    const gs = goals.picked.filter((g) => g.level === level && g.periodStart <= today && g.periodEnd >= today);
    return { level, total: gs.length, achieved: gs.filter((g) => g.progress.achieved).length, avgPct: gs.length ? Math.round(gs.reduce((a, g) => a + g.progress.pct, 0) / gs.length) : 0 };
  });

  // Reparto de las últimas 4 semanas.
  const last4 = addDays(monday, -21);
  const bySubject: Share[] = subjects.map((s) => ({
    name: s.name, color: s.color,
    minutes: done.filter((o) => o.categoryId === study && o.subjectId === s.id && o.date >= last4).reduce((a, o) => a + o.durationMin, 0),
  })).filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  const noSubject = done.filter((o) => o.categoryId === study && !o.subjectId && o.date >= last4).reduce((a, o) => a + o.durationMin, 0);
  if (noSubject) bySubject.push({ name: "Sin asignatura", color: "#9ca3af", minutes: noSubject });
  const bySport: Share[] = sports.map((s) => ({
    name: s.name, color: s.color, minutes: sessions.filter((x) => x.sportId === s.id && x.date >= last4).reduce((a, x) => a + x.durationMin, 0),
  })).filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  const byCategory: Share[] = cats.filter((c) => c.key !== "colegio" && c.key !== "festivo").map((c) => ({
    name: c.name, color: c.color, minutes: done.filter((o) => o.categoryId === c.id && o.date >= last4).reduce((a, o) => a + o.durationMin, 0),
  })).filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);

  // Constancia: días con algo hecho en los últimos 30 días y racha actual.
  const activeDays = new Set<string>([
    ...done.filter((o) => catKey.get(o.categoryId) !== "colegio").map((o) => o.date),
    ...doneTasks.map((t) => t.day).filter(Boolean),
    ...sessions.map((s) => s.date),
  ].filter((d) => d >= since30 && d <= today));
  let streak = 0;
  for (let d = activeDays.has(today) ? today : addDays(today, -1); activeDays.has(d); d = addDays(d, -1)) streak++;
  const days30 = Array.from({ length: 30 }, (_, i) => addDays(since30, i)).map((d) => ({ date: d, active: activeDays.has(d) }));

  const prev = addDays(monday, -7);
  const kpis = {
    tasks: { now: tasksIn(monday), prev: tasksIn(prev) },
    study: { now: studyMin(monday), prev: studyMin(prev) },
    training: { now: trainMin(monday), prev: trainMin(prev), sessions: trainCount(monday), prevSessions: trainCount(prev) },
    compliance: { now: compliance(monday), prev: compliance(prev) },
  };

  return {
    monday, from, kpis,
    series: {
      study: perWeek((w) => hours(studyMin(w))),
      tasks: perWeek(tasksIn),
      training: weeks.map((w) => ({ label: shortDay(w), value: trainMin(w), detail: `${trainCount(w)} ${trainCount(w) === 1 ? "entrenamiento" : "entrenamientos"}` })),
      // Solo las semanas en las que había algo que medir (una semana vacía no es un 0 %).
      compliance: weeks.filter((w) => compliance(w) != null).map((w) => {
        const c = completable.filter((o) => weekOf(o.date) === w);
        return { label: shortDay(w), value: compliance(w)!, detail: `${c.filter((o) => o.done).length} de ${c.length} hechas` };
      }),
      goals: goalWeeks.filter((g) => g.has).map(({ label, value, detail }) => ({ label, value, detail })),
    },
    current, bySubject, bySport, byCategory, activeDays: activeDays.size, streak, days30,
    empty: !done.length && !doneTasks.length && !sessions.length && !goals.picked.length,
  };
}
export type Stats = Awaited<ReturnType<typeof getStats>>;
