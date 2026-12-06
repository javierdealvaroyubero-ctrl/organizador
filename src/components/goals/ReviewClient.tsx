"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, CopyPlus } from "lucide-react";
import { addDays, weekRangeLabel } from "@/lib/dates";
import { periodLabel } from "@/lib/goals";
import { copyGoalAction, deleteGoalAction, saveReviewAction, setGoalDoneAction } from "@/app/goal-actions";
import { ConfirmButton } from "../Panel";
import { PageHeader } from "../PageHeader";
import { TaskList } from "../Tasks";
import { Toast } from "../calendar/Toast";
import { useCalendarMutation } from "../calendar/useCalendarMutation";
import { useHydrated } from "../useHydrated";
import { GoalRow } from "./GoalRow";
import type { GoalItem } from "./types";

type Stats = { tasksDone: number; studyMin: number; trainings: number; activitiesDone: number; missed: number };

export function ReviewClient({ week, today, goals, stats, pendingTasks, notes }: {
  week: string; today: string; goals: GoalItem[]; stats: Stats;
  pendingTasks: { id: string; title: string; priority: "alta" | "media" | "baja"; done: boolean; dueDate: string | null }[]; notes: string;
}) {
  const ready = useHydrated();
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const [text, setText] = useState(notes);
  const router = useRouter();
  const setOpenId = (id: string) => {
    const g = goals.find((x) => x.id === id);
    if (g) router.push(`/objetivos?vista=${g.level}&fecha=${g.periodStart}&objetivo=${g.id}`);
  };
  const achieved = goals.filter((g) => g.progress.achieved);
  const missed = goals.filter((g) => !g.progress.achieved);
  const href = (w: string) => `/objetivos/revision?semana=${w}`;
  const h = (m: number) => (m / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 });
  const current = week <= today && today <= addDays(week, 6);
  const stat = (n: string | number, label: string) => (
    <div className="flex flex-col rounded-xl bg-[#f6f6f9] px-3 py-2.5"><span className="text-2xl font-bold tabular-nums">{n}</span><span className="text-xs text-muted">{label}</span></div>
  );

  return (
    <>
      <PageHeader title="Revisión semanal" subtitle={`Semana del ${weekRangeLabel(week)}${current ? " (en curso)" : ""}`}>
        <Link className="btn" href="/objetivos"><ArrowLeft size={15} aria-hidden />Objetivos</Link>
        <Link className="btn px-2" href={href(addDays(week, -7))} aria-label="Semana anterior"><ChevronLeft size={16} /></Link>
        <Link className="btn px-2" href={href(addDays(week, 7))} aria-label="Semana siguiente"><ChevronRight size={16} /></Link>
      </PageHeader>

      <section className="card grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" aria-label="Resumen de la semana">
        {stat(`${achieved.length}/${goals.length}`, "objetivos cumplidos")}
        {stat(stats.tasksDone, "tareas completadas")}
        {stat(`${h(stats.studyMin)} h`, "de estudio completadas")}
        {stat(stats.trainings, "entrenamientos")}
        {stat(stats.activitiesDone, "actividades hechas")}
        {stat(stats.missed, "actividades sin hacer")}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card flex flex-col gap-3" aria-labelledby="h-nocump">
          <h2 id="h-nocump" className="text-[15px] font-semibold">Sin cumplir ({missed.length})</h2>
          {missed.length ? missed.map((g) => (
            <div key={g.id} className="flex flex-col gap-2 border-b border-line pb-3 last:border-0 last:pb-0">
              <GoalRow g={g} run={run} onOpen={() => setOpenId(g.id)} context={g.level === "diario" ? periodLabel(g.level, g.periodStart, today) : undefined} />
              <div className="ml-8 flex flex-wrap gap-1.5">
                <button className="btn h-8" disabled={busy || !ready} onClick={() => run(() => setGoalDoneAction(g.id, true))}>Marcar cumplido</button>
                <button className="btn h-8" disabled={busy || !ready} onClick={() => run(() => copyGoalAction(g.id))}>
                  <CopyPlus size={14} aria-hidden />{g.level === "diario" ? "Pasar al día siguiente" : "Pasar a la semana siguiente"}
                </button>
                <ConfirmButton small disabled={busy || !ready} confirm={`¿Eliminar «${g.title}»?`} onConfirm={() => run(() => deleteGoalAction(g.id))}>Eliminar</ConfirmButton>
              </div>
            </div>
          )) : <p className="text-sm text-muted">{goals.length ? "¡Todo cumplido!" : "No había objetivos semanales ni diarios esta semana."}</p>}
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-cump">
          <h2 id="h-cump" className="text-[15px] font-semibold">Cumplidos ({achieved.length})</h2>
          {achieved.length ? achieved.map((g) => <GoalRow key={g.id} g={g} run={run} onOpen={() => setOpenId(g.id)} />) : <p className="text-sm text-muted">Aún ninguno.</p>}
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-pend">
          <h2 id="h-pend" className="text-[15px] font-semibold">Tareas pendientes de esta semana o antes</h2>
          <p className="-mt-1.5 text-xs text-muted">Pulsa una tarea para pasarla a otro día o cambiar su prioridad.</p>
          <TaskList tasks={pendingTasks} today={today} empty="No hay tareas pendientes. ¡Bien!" />
        </section>
        <section className="card flex flex-col gap-3" aria-labelledby="h-notas">
          <h2 id="h-notas" className="text-[15px] font-semibold">Notas de la semana</h2>
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run(() => saveReviewAction(week, text)); }}>
            <textarea className="input h-36 py-2" value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} aria-label="Notas de la revisión"
              placeholder="¿Qué ha ido bien? ¿Qué ha costado? ¿Qué vas a cambiar la semana que viene?" />
            <button className="btn btn-primary self-start" disabled={busy || !ready}>Guardar notas</button>
          </form>
        </section>
      </div>

      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </>
  );
}
