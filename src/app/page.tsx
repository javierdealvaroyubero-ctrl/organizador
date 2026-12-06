import Link from "next/link";
import { getCategories, getHomeTasks, getOccurrences, getSubjects, getUserId } from "@/lib/data";
import { longDate, startOfWeek, todayISO } from "@/lib/dates";
import { goalsWithProgress } from "@/lib/goal-data";
import { Page, PageHeader } from "@/components/PageHeader";
import { QuickAddTask, TaskList } from "@/components/Tasks";
import { TodayActivities } from "@/components/TodayActivities";
import { HomeGoals } from "@/components/goals/HomeGoals";

export const dynamic = "force-dynamic";

export default async function Home() {
  const userId = await getUserId();
  const today = todayISO();
  const monday = startOfWeek(today);
  const [tasks, occ, cats, subjects, { picked: goals }] = await Promise.all([
    getHomeTasks(userId, today), getOccurrences(userId, today, today), getCategories(userId), getSubjects(userId),
    goalsWithProgress(userId, (g) => (g.level === "diario" && g.periodStart === today) || (g.level === "semanal" && g.periodStart === monday)),
  ]);
  const todayOcc = occ.filter((o) => !o.cancelled);
  const school = cats.find((c) => c.key === "colegio")?.id;
  const completable = todayOcc.filter((o) => !o.locked && o.categoryId !== school);
  const done = tasks.filter((t) => t.done).length + completable.filter((o) => o.done).length;
  const total = tasks.length + completable.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const late = tasks.filter((t) => !t.done && t.dueDate && t.dueDate < today).length;
  const hour = Number(new Intl.DateTimeFormat("es-ES", { hour: "numeric", hour12: false, timeZone: "Europe/Madrid" }).format(new Date()));
  const greeting = hour < 14 ? "Buenos días" : hour < 21 ? "Buenas tardes" : "Buenas noches";

  return (
    <Page>
      <PageHeader title={greeting} subtitle={longDate(today)}><QuickAddTask /></PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <section className="card flex flex-col gap-3" aria-labelledby="h-progreso">
          <h2 id="h-progreso" className="text-[15px] font-semibold">Progreso de hoy</h2>
          <div className="flex items-baseline gap-2"><span className="text-4xl font-bold tracking-tight" data-testid="progress-done">{done}</span><span className="text-muted">de {total} completadas</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-[#eeeef2]"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="text-xs text-muted">Cuenta tus tareas de hoy (y las atrasadas) y las actividades de hoy que se pueden completar.</p>
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-actividades">
          <div className="flex items-center justify-between"><h2 id="h-actividades" className="text-[15px] font-semibold">Actividades de hoy</h2><Link href={`/calendario?vista=dia&fecha=${today}`} className="text-sm font-medium text-indigo-700">Ver el día</Link></div>
          <TodayActivities occurrences={todayOcc} categories={cats} subjects={subjects} />
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-tareas">
          <h2 id="h-tareas" className="text-[15px] font-semibold">Tareas y prioridades</h2>
          {late > 0 && <p className="-mt-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">Tienes {late === 1 ? "1 tarea atrasada" : `${late} tareas atrasadas`}. Púlsala para pasarla a otro día.</p>}
          <TaskList today={today} tasks={tasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority, done: t.done, dueDate: t.dueDate }))} />
        </section>
        <HomeGoals goals={goals} today={today} monday={monday} />
      </div>
    </Page>
  );
}
