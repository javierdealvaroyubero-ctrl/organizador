import Link from "next/link";
import { getCategories, getOccurrences, getSubjects, getTasks, getUserId } from "@/lib/data";
import { formatMinutes, longDate, todayISO } from "@/lib/dates";
import { Page, PageHeader } from "@/components/PageHeader";
import { QuickAddTask, TaskList } from "@/components/Tasks";
import { colorFor } from "@/lib/colors";

export const dynamic = "force-dynamic";

export default async function Home() {
  const userId = await getUserId();
  const today = todayISO();
  const [tasks, occ, cats, subjects] = await Promise.all([getTasks(userId), getOccurrences(userId, today, today), getCategories(userId), getSubjects(userId)]);
  const todayOcc = occ.filter((o) => !o.cancelled);
  const done = tasks.filter((t) => t.done).length + todayOcc.filter((o) => o.done).length;
  const total = tasks.length + todayOcc.filter((o) => !o.locked).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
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
          <p className="text-xs text-muted">Cuenta tus tareas y las actividades de hoy que se pueden completar.</p>
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-actividades">
          <div className="flex items-center justify-between"><h2 id="h-actividades" className="text-[15px] font-semibold">Actividades de hoy</h2><Link href="/calendario" className="text-sm font-medium text-indigo-700">Calendario</Link></div>
          {todayOcc.length === 0 && <p className="text-sm text-muted">No tienes nada programado hoy.</p>}
          {todayOcc.map((o) => (
            <div key={o.key} className="flex items-center gap-3">
              <span className="w-1 self-stretch rounded" style={{ background: colorFor(o, cats, subjects) }} />
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{o.title}</div><div className="text-xs text-muted">{formatMinutes(o.startMin)}–{formatMinutes(o.startMin + o.durationMin)}</div></div>
            </div>
          ))}
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-tareas">
          <h2 id="h-tareas" className="text-[15px] font-semibold">Tareas y prioridades</h2>
          <TaskList tasks={tasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority, done: t.done }))} />
        </section>
      </div>
      <p className="text-xs text-muted">Objetivos, entrenamientos y sesiones de estudio se añadirán a esta pantalla en sus fases.</p>
    </Page>
  );
}
