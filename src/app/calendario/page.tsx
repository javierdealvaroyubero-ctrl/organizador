import {
  getActivityMeta, getAllDay, getBacklog, getCategories, getDayTasks, getMarkers, getOccurrences, getPreferences,
  getSeriesInfo, getSubjects, getTasksForActivities, getUserId,
} from "@/lib/data";
import { addDays, isISODate, parseISO, startOfWeek, todayISO } from "@/lib/dates";
import { CalendarApp, type View } from "@/components/calendar/CalendarApp";
import { getAllGoals, goalsWithProgress } from "@/lib/goal-data";
import { periodEndOf } from "@/lib/goals";

export const dynamic = "force-dynamic";

const VIEWS: View[] = ["dia", "semana", "mes", "año"];

/** Rango de fechas que necesita cada vista. */
function rangeFor(view: View, anchor: string): [string, string] {
  if (view === "dia") return [anchor, anchor];
  if (view === "semana") { const m = startOfWeek(anchor); return [m, addDays(m, 6)]; }
  if (view === "año") return [`${anchor.slice(0, 4)}-01-01`, `${anchor.slice(0, 4)}-12-31`];
  const first = anchor.slice(0, 7) + "-01";
  const next = parseISO(first); next.setUTCMonth(next.getUTCMonth() + 1);
  const last = addDays(next.toISOString().slice(0, 10), -1);
  return [startOfWeek(first), addDays(startOfWeek(last), 6)];
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ vista?: string; fecha?: string; semana?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const view: View = VIEWS.includes(sp.vista as View) ? (sp.vista as View) : "semana";
  const raw = sp.fecha ?? sp.semana;
  const anchor = raw && isISODate(raw) ? raw : today;
  const [from, to] = rangeFor(view, anchor);
  const userId = await getUserId();

  const [prefs, categories, subjects, backlog, allDay] = await Promise.all([
    getPreferences(userId), getCategories(userId), getSubjects(userId), getBacklog(userId), getAllDay(userId, from, to),
  ]);
  // En la vista de año solo hacen falta los marcadores (exámenes, viajes, festivos)
  const occurrences = view === "año" ? [] : await getOccurrences(userId, from, to);
  const activityIds = occurrences.filter((o) => o.source === "activity").map((o) => o.key);
  const seriesIds = [...new Set(occurrences.map((o) => o.seriesId).filter((x): x is string => !!x))];
  const [tasks, dayTasks, activityMeta, series, markers] = await Promise.all([
    getTasksForActivities(userId, activityIds),
    view === "dia" ? getDayTasks(userId, anchor, activityIds) : Promise.resolve([]),
    getActivityMeta(userId, activityIds),
    getSeriesInfo(userId, seriesIds),
    view === "año" ? getMarkers(userId, from, to) : Promise.resolve([]),
  ]);

  // Objetivos: los del día y su semana (vista de día) y los que se pueden ligar a una actividad del rango
  const [{ picked: dayGoals }, goalOpts] = await Promise.all([
    view === "dia"
      ? goalsWithProgress(userId, (g) => (g.level === "diario" && g.periodStart === anchor) || (g.level === "semanal" && g.periodStart === startOfWeek(anchor)))
      : Promise.resolve({ picked: [] }),
    view === "año" ? Promise.resolve([]) : getAllGoals(userId),
  ]);
  const goalOptions = goalOpts.filter((g) => g.periodStart <= to && periodEndOf(g.level, g.periodStart) >= from)
    .map((g) => ({ id: g.id, title: g.title, level: g.level, periodStart: g.periodStart }));

  return (
    <CalendarApp dayGoals={dayGoals} goalOptions={goalOptions} view={view} anchor={anchor} today={today} prefs={prefs} categories={categories} subjects={subjects}
      occurrences={occurrences} allDay={allDay} tasks={tasks} dayTasks={dayTasks} activityMeta={activityMeta} series={series} markers={markers}
      backlog={backlog.map((b) => ({ id: b.id, title: b.title, categoryId: b.categoryId, subjectId: b.subjectId, durationMin: b.durationMin, priority: b.priority, dueDate: b.dueDate }))} />
  );
}
