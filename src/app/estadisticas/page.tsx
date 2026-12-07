import Link from "next/link";
import clsx from "clsx";
import { getUserId } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { getStats, type Share } from "@/lib/stats-data";
import { LEVEL_LABEL } from "@/lib/goals";
import { durationLabel } from "@/lib/time";
import { Page, PageHeader } from "@/components/PageHeader";
import { BarChart, LineChart } from "@/components/charts";

export const dynamic = "force-dynamic";

const card = "card flex flex-col gap-3";
const h2 = "text-[15px] font-semibold";
const mins = (m: number) => (m ? durationLabel(Math.round(m)) : "0 min");

function Kpi({ label, value, now, prev, unit, hint }: { label: string; value: string; now: number; prev: number; unit: (n: number) => string; hint?: string }) {
  const d = now - prev;
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-white p-3.5">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="text-2xl font-bold tracking-tight" data-testid={`kpi-${label}`}>{value}</div>
      <div className={clsx("text-xs", d > 0 ? "text-emerald-700" : d < 0 ? "text-amber-800" : "text-muted")}>
        {d === 0 ? "Igual que la semana pasada" : `${d > 0 ? "+" : "−"}${unit(Math.abs(d))} que la semana pasada`}
      </div>
      {hint && <div className="text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

/** Reparto en barras horizontales con el valor escrito (sin depender del color). */
function Shares({ items, empty }: { items: Share[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  const max = Math.max(...items.map((i) => i.minutes));
  return (
    <ul className="flex flex-col gap-2">
      {items.slice(0, 10).map((i) => (
        <li key={i.name} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-2 text-sm">
          <span className="truncate">{i.name}</span>
          <span className="h-2.5 rounded-full bg-[#f0f0f4]"><span className="block h-2.5 rounded-full" style={{ width: `${Math.max(3, (i.minutes / max) * 100)}%`, background: i.color }} /></span>
          <span className="text-xs tabular-nums text-muted">{mins(i.minutes)}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function EstadisticasPage() {
  const userId = await getUserId();
  const today = todayISO();
  const s = await getStats(userId, today);
  return (
    <Page>
      <PageHeader title="Estadísticas" subtitle="Calculadas solo con lo que has marcado como hecho y registrado" />
      {s.empty && (
        <div className="card text-sm text-muted">
          Todavía no hay datos suficientes. Marca actividades como hechas, completa tareas, registra entrenamientos o crea objetivos y aquí verás tu evolución.
          También puedes <Link className="text-indigo-700 underline" href="/configuracion">cargar los datos de demostración</Link> para ver cómo queda.
        </div>
      )}

      <section aria-labelledby="h-semana" className="flex flex-col gap-3">
        <h2 id="h-semana" className={h2}>Esta semana</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Tareas completadas" value={String(s.kpis.tasks.now)} now={s.kpis.tasks.now} prev={s.kpis.tasks.prev} unit={String} />
          <Kpi label="Estudio hecho" value={mins(s.kpis.study.now)} now={s.kpis.study.now} prev={s.kpis.study.prev} unit={mins} hint="Actividades de estudio marcadas como hechas" />
          <Kpi label="Entrenamiento" value={mins(s.kpis.training.now)} now={s.kpis.training.now} prev={s.kpis.training.prev} unit={mins} hint={`${s.kpis.training.sessions} ${s.kpis.training.sessions === 1 ? "sesión" : "sesiones"} registradas`} />
          {s.kpis.compliance.now == null
            ? <div className="flex flex-col gap-1 rounded-xl border border-line bg-white p-3.5"><div className="text-xs font-medium text-muted">Cumplimiento del calendario</div><div className="text-2xl font-bold tracking-tight">—</div><div className="text-xs text-muted">Aún no ha terminado ninguna actividad prevista esta semana{s.kpis.compliance.prev != null ? ` (la semana pasada: ${s.kpis.compliance.prev} %)` : ""}</div></div>
            : <Kpi label="Cumplimiento del calendario" value={`${s.kpis.compliance.now} %`} now={s.kpis.compliance.now} prev={s.kpis.compliance.prev ?? s.kpis.compliance.now} unit={(n) => `${n} puntos`} hint="Actividades hechas de las previstas hasta ahora (sin clases)" />}
        </div>
      </section>

      <section className={card} aria-labelledby="h-objetivos">
        <h2 id="h-objetivos" className={h2}>Objetivos en curso</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {s.current.map((c) => (
            <div key={c.level} className="rounded-xl bg-[#f6f6f9] p-3">
              <div className="text-xs font-medium text-muted">{LEVEL_LABEL[c.level]}</div>
              <div className="text-lg font-semibold">{c.total ? `${c.achieved} de ${c.total}` : "—"}</div>
              <div className="text-xs text-muted">{c.total ? `cumplidos · progreso medio ${c.avgPct} %` : "sin objetivos ahora"}</div>
            </div>
          ))}
        </div>
        {s.series.goals.length > 1 && (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium">Objetivos semanales cumplidos</h3>
            <LineChart points={s.series.goals} unit="%" name="Objetivos semanales cumplidos" target={100} />
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card} aria-labelledby="h-estudio">
          <h2 id="h-estudio" className={h2}>Horas de estudio por semana</h2>
          <BarChart points={s.series.study} unit="h" name="Horas de estudio" />
          <h3 className="text-sm font-medium">Por asignatura (últimas 4 semanas)</h3>
          <Shares items={s.bySubject} empty="Sin estudio marcado como hecho en las últimas 4 semanas." />
        </section>
        <section className={card} aria-labelledby="h-entreno">
          <h2 id="h-entreno" className={h2}>Minutos de entrenamiento por semana</h2>
          <BarChart points={s.series.training} unit="min" name="Minutos de entrenamiento" />
          <h3 className="text-sm font-medium">Por deporte (últimas 4 semanas)</h3>
          <Shares items={s.bySport} empty="Sin entrenamientos registrados en las últimas 4 semanas." />
        </section>
        <section className={card} aria-labelledby="h-tareas">
          <h2 id="h-tareas" className={h2}>Tareas completadas por semana</h2>
          <BarChart points={s.series.tasks} unit="tareas" name="Tareas completadas" integer />
        </section>
        <section className={card} aria-labelledby="h-cumplimiento">
          <h2 id="h-cumplimiento" className={h2}>Cumplimiento del calendario</h2>
          {s.series.compliance.length ? <LineChart points={s.series.compliance} unit="%" name="Cumplimiento del calendario" /> : <p className="text-sm text-muted">Todavía no hay actividades previstas terminadas.</p>}
          <p className="text-xs text-muted">Porcentaje de actividades previstas (sin contar clases ni lo cancelado) que marcaste como hechas.</p>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card} aria-labelledby="h-reparto">
          <h2 id="h-reparto" className={h2}>En qué has empleado el tiempo (últimas 4 semanas)</h2>
          <Shares items={s.byCategory} empty="Todavía no has marcado actividades como hechas." />
        </section>
        <section className={card} aria-labelledby="h-constancia">
          <h2 id="h-constancia" className={h2}>Constancia</h2>
          <p className="text-sm"><b>{s.activeDays}</b> de los últimos 30 días con algo hecho · racha actual: <b>{s.streak} {s.streak === 1 ? "día" : "días"}</b></p>
          <div className="grid grid-cols-10 gap-1" aria-label="Días con algo hecho en los últimos 30 días">
            {s.days30.map((d) => (
              <span key={d.date} title={`${d.date}: ${d.active ? "con actividad" : "sin actividad"}`}
                className={clsx("flex aspect-square items-center justify-center rounded-md text-[10px]", d.active ? "bg-emerald-500 text-white" : "bg-[#efeff3] text-muted")}>
                {Number(d.date.slice(8))}
              </span>
            ))}
          </div>
          <p className="text-xs text-muted">Cuenta un día si completaste una tarea, marcaste una actividad como hecha o registraste un entrenamiento.</p>
        </section>
      </div>
    </Page>
  );
}
