"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { AlertTriangle, CalendarPlus, Repeat, Save, Sparkles, Trash2 } from "lucide-react";
import { addDays, DOW_LONG, longDate } from "@/lib/dates";
import { COACH_DISCLAIMER, INTENSITY, minutesText } from "@/lib/training";
import { applyRoutinePlanAction, applyWeekPlanAction, deletePlanAction, generateRoutinesAction, generateWeekPlanAction } from "@/app/training-actions";
import type { RoutinePlan, WeekPlan } from "@/server/training/ai";
import { Markdown } from "../Markdown";
import { fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { useSettle } from "../useSettle";
import { card, h2, NoSports, type Common, type PlanFull, type PlanSummary } from "./TrainingApp";

const INT_CLS = { suave: "bg-emerald-50 text-emerald-800", moderada: "bg-amber-50 text-amber-900", alta: "bg-red-50 text-red-800" } as const;

export function Coach({ sports, run, busy, plans, plan, thisMonday }: Common & { plans: PlanSummary[]; plan: PlanFull | null; thisMonday: string }) {
  const ready = useHydrated();
  const router = useRouter();
  const settle = useSettle(); // la navegación tras la acción a veces se quedaba en espera (ver useSettle)
  const [thinking, setThinking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gyms = sports.filter((s) => s.kind === "gimnasio");
  const [wk, setWk] = useState({ weekStart: addDays(thisMonday, 7), notes: "" });
  const [rt, setRt] = useState({ sportId: gyms[0]?.id ?? "", daysPerWeek: String(gyms[0]?.daysPerWeek ?? 3), minutes: String(gyms[0]?.minutesPerSession ?? 60), focus: gyms[0]?.goal ?? "", equipment: "" });
  if (!sports.length) return <NoSports />;

  const ask = async (what: string, fn: () => Promise<{ ok: true; id: string } | { ok: false; error: string }>) => {
    setThinking(what);
    setError(null);
    try {
      const r = await fn();
      if (r.ok) { router.push(`/entrenamientos?tab=ia&plan=${r.id}`, { scroll: true }); settle(); }
      else setError(r.error);
    } catch {
      setError("No se ha podido conectar. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setThinking(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="note"><AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden />{COACH_DISCLAIMER}</p>
      {plan && <PlanView plan={plan} run={run} busy={busy || !ready} onDeleted={() => router.push("/entrenamientos?tab=ia")} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <form className={card} aria-label="Plan semanal" onSubmit={(e) => { e.preventDefault(); ask("plan", () => generateWeekPlanAction(wk)); }}>
          <h2 className={h2}>Plan semanal con todos tus deportes</h2>
          <p className="text-sm text-muted">La IA reparte tus deportes en la semana según tu perfil, lo que ya tienes en el calendario, tus huecos libres, tus últimos entrenamientos y la recuperación muscular.</p>
          <label className={fieldLabel}>Semana
            <select className="input" value={wk.weekStart} onChange={(e) => setWk({ ...wk, weekStart: e.target.value })}>
              <option value={thisMonday}>Esta semana (desde el {longDate(thisMonday).toLowerCase()})</option>
              <option value={addDays(thisMonday, 7)}>La semana que viene (desde el {longDate(addDays(thisMonday, 7)).toLowerCase()})</option>
            </select>
          </label>
          <label className={fieldLabel}>Algo a tener en cuenta (opcional)<input className="input" value={wk.notes} onChange={(e) => setWk({ ...wk, notes: e.target.value })} maxLength={500} placeholder="p. ej. el sábado tengo partido; semana de exámenes" /></label>
          <button className="btn btn-primary self-start" disabled={!!thinking || !ready}><Sparkles size={15} aria-hidden />{thinking === "plan" ? "Pensando el plan…" : "Proponer plan"}</button>
        </form>
        <form className={card} aria-label="Rutinas con IA" onSubmit={(e) => { e.preventDefault(); ask("rutina", () => generateRoutinesAction({ sportId: rt.sportId, daysPerWeek: Number(rt.daysPerWeek), minutes: Number(rt.minutes), focus: rt.focus, equipment: rt.equipment })); }}>
          <h2 className={h2}>Crear rutinas de gimnasio</h2>
          {gyms.length ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <label className={fieldLabel}>Deporte<select className="input" value={rt.sportId} onChange={(e) => setRt({ ...rt, sportId: e.target.value })}>{gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
                <label className={fieldLabel}>Días/semana<input className="input" inputMode="numeric" value={rt.daysPerWeek} onChange={(e) => setRt({ ...rt, daysPerWeek: e.target.value })} /></label>
                <label className={fieldLabel}>Minutos<input className="input" inputMode="numeric" value={rt.minutes} onChange={(e) => setRt({ ...rt, minutes: e.target.value })} /></label>
              </div>
              <label className={fieldLabel}>Enfoque<input className="input" value={rt.focus} onChange={(e) => setRt({ ...rt, focus: e.target.value })} maxLength={300} placeholder="p. ej. fuerza general, mejorar para el fútbol" /></label>
              <label className={fieldLabel}>Material disponible<input className="input" value={rt.equipment} onChange={(e) => setRt({ ...rt, equipment: e.target.value })} maxLength={300} placeholder="p. ej. gimnasio completo / solo mancuernas en casa" /></label>
              <button className="btn btn-primary self-start" disabled={!!thinking || !ready}><Sparkles size={15} aria-hidden />{thinking === "rutina" ? "Creando rutinas…" : "Proponer rutinas"}</button>
            </>
          ) : <p className="text-sm text-muted">Añade un deporte de tipo gimnasio en «Deportes» para crear rutinas.</p>}
        </form>
      </div>
      {thinking && <p role="status" className="text-sm text-muted">La IA está preparando la propuesta. Puede tardar un minuto.</p>}
      {error && <p role="alert" className="whitespace-pre-line rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {plans.length > 0 && (
        <section className={card} aria-labelledby="h-propuestas">
          <h2 id="h-propuestas" className={h2}>Propuestas anteriores</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <Link className={clsx("min-w-0 flex-1 truncate hover:underline", plan?.id === p.id && "font-semibold")} href={`/entrenamientos?tab=ia&plan=${p.id}`}>{p.title}</Link>
                <span className="text-xs text-muted">{p.kind === "plan" ? "Plan semanal" : "Rutinas"} · {new Date(p.createdAt).toLocaleDateString("es-ES")}{p.appliedAt ? " · aplicado" : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PlanView({ plan, run, busy, onDeleted }: { plan: PlanFull; run: Common["run"]; busy: boolean; onDeleted: () => void }) {
  const isWeek = plan.kind === "plan";
  const del = async () => {
    if (!window.confirm("¿Borrar esta propuesta? Lo que ya hayas añadido al calendario o guardado se conserva.")) return;
    await deletePlanAction(plan.id);
    onDeleted();
  };
  return (
    <section className={`${card} ring-2 ring-indigo-100`} aria-label="Propuesta de la IA" data-testid="plan-view">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles size={16} className="text-indigo-600" aria-hidden />
        <h2 className={h2}>{plan.title}</h2>
        {plan.appliedAt && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">Aplicado</span>}
        <span className="flex-1" />
        <button className="btn h-8 border-transparent" onClick={del} aria-label="Borrar propuesta"><Trash2 size={14} /></button>
      </div>
      {isWeek ? <WeekView plan={plan} run={run} busy={busy} /> : <RoutineView plan={plan} run={run} busy={busy} />}
    </section>
  );
}

function Warnings({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <ul className="flex flex-col gap-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
      {list.map((w, i) => <li key={i} className="flex gap-2"><AlertTriangle size={14} className="mt-0.5 flex-none" aria-hidden />{w}</li>)}
    </ul>
  );
}

function WeekView({ plan, run, busy }: { plan: PlanFull; run: Common["run"]; busy: boolean }) {
  const c = plan.content as WeekPlan;
  const monday = (plan.params as { weekStart: string }).weekStart;
  const total = c.days.reduce((a, d) => a + d.items.reduce((b, i) => b + i.durationMin, 0), 0);
  return (
    <>
      <p className="text-sm text-muted">Semana del {longDate(monday).toLowerCase()} · {c.days.reduce((a, d) => a + d.items.length, 0)} sesiones · {minutesText(total)}</p>
      <Markdown>{c.summary}</Markdown>
      <Warnings list={c.warnings} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {c.days.map((d) => (
          <div key={d.weekday} className={clsx("flex flex-col gap-1.5 rounded-xl p-3 ring-1 ring-line", d.rest && "bg-[#f6f6f9]")} data-testid="plan-day">
            <p className="text-sm font-semibold capitalize">{DOW_LONG[d.weekday]} <span className="font-normal text-muted">{+addDays(monday, d.weekday).slice(8)}</span></p>
            {d.rest ? <p className="text-sm text-muted">Descanso{d.note ? `: ${d.note}` : ""}</p> : (
              <>
                {d.items.map((it, i) => (
                  <div key={i} className="flex flex-col gap-0.5 text-sm">
                    <p className="font-medium">{it.start ? `${it.start} · ` : ""}{it.title || it.sport}</p>
                    <p className="flex flex-wrap items-center gap-1 text-xs text-muted">
                      <span className={clsx("rounded-full px-1.5 py-0.5", INT_CLS[it.intensity])}>{INTENSITY[it.intensity]}</span>{it.durationMin} min{it.routine ? ` · ${it.routine}` : ""}
                    </p>
                    {it.details && <p className="text-xs">{it.details}</p>}
                  </div>
                ))}
                {d.note && <p className="text-xs text-muted">{d.note}</p>}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy} onClick={() => run(() => applyWeekPlanAction(plan.id, "semana"))}><CalendarPlus size={15} aria-hidden />Añadir solo esa semana</button>
        <button className="btn" disabled={busy} onClick={() => run(() => applyWeekPlanAction(plan.id, "cada_semana"))}><Repeat size={15} aria-hidden />Repetir cada semana</button>
      </div>
      <p className="text-xs text-muted">Se añade en la categoría Entreno, sin mover nada de lo que ya tienes; si algo se solapa te avisa. Puedes deshacerlo justo después.</p>
    </>
  );
}

function RoutineView({ plan, run, busy }: { plan: PlanFull; run: Common["run"]; busy: boolean }) {
  const c = plan.content as RoutinePlan;
  return (
    <>
      <Markdown>{c.advice}</Markdown>
      <Warnings list={c.warnings} />
      <div className="grid gap-3 md:grid-cols-2">
        {c.routines.map((r, i) => (
          <div key={i} className="flex flex-col gap-1.5 rounded-xl p-3 ring-1 ring-line" data-testid="plan-routine">
            <p className="font-semibold">{r.name}</p>
            <p className="text-xs text-muted">{r.focus}{r.suggestedDays ? ` · ${r.suggestedDays}` : ""}</p>
            <ol className="flex flex-col gap-1 text-sm">
              {r.exercises.map((e, j) => (
                <li key={j}><span className="font-medium">{e.exercise}</span> <span className="text-muted">{e.sets} × {e.repsMin === e.repsMax ? e.repsMin : `${e.repsMin}-${e.repsMax}`} · descanso {e.restSec} s</span>{e.notes ? <span className="block text-xs text-muted">{e.notes}</span> : null}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <button className="btn btn-primary self-start" disabled={busy} onClick={() => run(() => applyRoutinePlanAction(plan.id))}><Save size={15} aria-hidden />Guardar como mis rutinas</button>
    </>
  );
}
