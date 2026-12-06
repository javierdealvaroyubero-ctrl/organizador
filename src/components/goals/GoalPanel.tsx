"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarPlus, CopyPlus, Pencil, Plus } from "lucide-react";
import clsx from "clsx";
import { formatMinutes, longDate } from "@/lib/dates";
import { LEVEL_LABEL, LEVEL_PLURAL, LOWER, periodLabel, periodStartOf, progressText } from "@/lib/goals";
import type { CalResult } from "@/server/calendar";
import { copyGoalAction, deleteGoalAction, logGoalProgressAction, planGoalBlocksAction, setGoalDoneAction } from "@/app/goal-actions";
import { ConfirmButton, Shell } from "../Panel";
import { CheckBox, QuickAddTask, TaskList } from "../Tasks";
import { useHydrated } from "../useHydrated";
import type { Cat, Subj } from "../calendar/types";
import { GoalRow, ProgressBar } from "./GoalRow";
import type { GoalDraft } from "./GoalForm";
import { METRIC_LABEL, type GoalActivity, type GoalItem, type GoalTask } from "./types";

type Run = (fn: () => Promise<CalResult>) => Promise<CalResult | null>;

/** Detalles de un objetivo: progreso, objetivos más pequeños, tareas, actividades y acciones. */
export function GoalPanel({ goal, all, tasks, activities, categories, subjects, today, run, busy, onClose, onOpen, onEdit, onAddChild, footer }: {
  goal: GoalItem; all: GoalItem[]; tasks: GoalTask[]; activities: GoalActivity[]; categories: Cat[]; subjects: Subj[]; today: string;
  run: Run; busy: boolean; onClose: () => void; onOpen: (id: string) => void; onEdit: () => void; onAddChild: (d: GoalDraft) => void; footer?: React.ReactNode;
}) {
  const ready = useHydrated();
  const p = goal.progress;
  const parent = goal.parentId ? all.find((g) => g.id === goal.parentId) : undefined;
  const kids = all.filter((g) => g.parentId === goal.id);
  const myTasks = tasks.filter((t) => t.goalId === goal.id);
  const myActs = activities.filter((a) => a.goalId === goal.id);
  const lower = LOWER[goal.level];
  const [value, setValue] = useState(String(Number(goal.current) || 0));
  const [block, setBlock] = useState(60);
  const cat = categories.find((c) => c.id === goal.categoryId);
  const subj = subjects.find((s) => s.id === goal.subjectId);
  const isPast = goal.periodEnd < today;
  const childDate = today >= goal.periodStart && today <= goal.periodEnd ? today : goal.periodStart;
  const h3 = "text-[13px] font-semibold uppercase tracking-wide text-muted";

  return (
    <Shell label="Detalles del objetivo" onClose={onClose} footer={footer}
      badge={<span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-indigo-800">{LEVEL_LABEL[goal.level]} · {periodLabel(goal.level, goal.periodStart, today)}</span>}>
      <div className="flex items-start gap-3">
        <div className="pt-1">
          <CheckBox checked={goal.done || p.achieved} label={goal.done ? "Marcar como pendiente" : p.achieved ? "Ya cumplido con tus datos" : "Marcar como cumplido"}
            onClick={() => { if (!(p.achieved && !goal.done)) run(() => setGoalDoneAction(goal.id, !goal.done)); }} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold leading-snug">{goal.title}</h2>
          <p className="text-xs text-muted">
            {[goal.priority === "alta" ? "Prioridad alta" : goal.priority === "baja" ? "Prioridad baja" : null, cat?.name, subj?.name,
              goal.deadline ? `Fecha límite: ${longDate(goal.deadline).toLowerCase()}` : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button className="btn px-2" onClick={onEdit} aria-label="Editar objetivo"><Pencil size={15} /></button>
      </div>

      <section className="flex flex-col gap-2 rounded-2xl border border-line p-3.5" aria-label="Progreso">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold tabular-nums" data-testid="goal-pct">{p.pct} %</span>
          <span className="text-sm text-muted">{progressText(goal, p)}</span>
          {p.achieved && <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Cumplido</span>}
        </div>
        <ProgressBar pct={p.pct} achieved={p.achieved} />
        <p className="text-xs text-muted">{goal.measurable ? METRIC_LABEL[goal.metric] + ". " : ""}{p.source}</p>
        {goal.measurable && goal.metric === "manual" && (
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => logGoalProgressAction(goal.id, Number(value.replace(",", ".")))); }}>
            <label className="flex flex-1 flex-col gap-1 text-[12.5px] font-medium text-[#3b3e47]">Llevo
              <input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Valor actual" />
            </label>
            <button className="btn btn-primary h-10" disabled={busy || !ready}>Apuntar</button>
          </form>
        )}
        {goal.measurable && goal.metric === "horas" && !p.achieved && !isPast && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
            <label className="flex items-center gap-1.5 text-xs text-muted">Bloques de
              <select className="input h-8 w-auto" value={block} onChange={(e) => setBlock(Number(e.target.value))}>
                {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`.replace(".5", ",5")}</option>)}
              </select>
            </label>
            <button className="btn" disabled={busy || !ready} onClick={() => run(() => planGoalBlocksAction(goal.id, block))}>
              <CalendarPlus size={15} aria-hidden />Repartir en el calendario
            </button>
          </div>
        )}
      </section>

      {parent && (
        <button className="flex items-center gap-2 rounded-xl bg-[#f6f6f9] px-3 py-2 text-left text-sm" onClick={() => onOpen(parent.id)}>
          <ArrowUpRight size={15} className="flex-none text-muted" aria-hidden />
          <span className="min-w-0 flex-1">Forma parte de <b className="font-semibold">«{parent.title}»</b> <span className="text-muted">({LEVEL_LABEL[parent.level].toLowerCase()}, {parent.progress.pct} %)</span></span>
        </button>
      )}

      {lower && (
        <section className="flex flex-col gap-2.5" aria-label="Objetivos más pequeños">
          <h3 className={h3}>Objetivos más pequeños</h3>
          {kids.length ? kids.map((k) => <GoalRow key={k.id} g={k} run={run} onOpen={() => onOpen(k.id)} context={periodLabel(k.level, k.periodStart, today)} />)
            : <p className="text-sm text-muted">Divide este objetivo en objetivos {LEVEL_PLURAL[lower].toLowerCase()} más fáciles; su progreso subirá solo.</p>}
          <button className="btn self-start" onClick={() => onAddChild({ level: lower, date: periodStartOf(lower, childDate), parentId: goal.id })}>
            <Plus size={15} aria-hidden />Añadir objetivo más pequeño
          </button>
        </section>
      )}

      <section className="flex flex-col gap-2.5" aria-label="Tareas del objetivo">
        <h3 className={h3}>Tareas</h3>
        <TaskList tasks={myTasks} today={today} empty="Sin tareas. Añade acciones concretas para avanzar." />
        <QuickAddTask goalId={goal.id} dueDate={today >= goal.periodStart && today <= goal.periodEnd ? today : goal.periodStart} label="Nueva tarea del objetivo" placeholder="Añadir una acción y pulsar Intro" />
      </section>

      {myActs.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Actividades ligadas">
          <h3 className={h3}>En el calendario</h3>
          {myActs.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-sm">
              <span className={clsx("min-w-0 flex-1 truncate", a.done && "text-muted line-through")}>{a.title}</span>
              {a.date ? (
                <Link className="text-xs font-medium text-indigo-700" href={`/calendario?vista=dia&fecha=${a.date}`}>
                  {longDate(a.date).split(",")[0].slice(0, 3)} {a.date.slice(8)}/{a.date.slice(5, 7)}{a.startMin != null ? ` · ${formatMinutes(a.startMin)}` : ""}
                </Link>
              ) : <span className="text-xs text-muted">Por planificar · {a.durationMin} min</span>}
            </div>
          ))}
        </section>
      )}

      {goal.notes && <p className="whitespace-pre-wrap rounded-xl bg-[#f6f6f9] p-3 text-sm">{goal.notes}</p>}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
        <button className="btn" disabled={busy || !ready} onClick={() => run(() => copyGoalAction(goal.id))}>
          <CopyPlus size={15} aria-hidden />Repetir {goal.level === "diario" ? "mañana" : goal.level === "semanal" ? "la semana que viene" : goal.level === "mensual" ? "el mes que viene" : "el año que viene"}
        </button>
        <ConfirmButton disabled={busy || !ready}
          confirm={`¿Eliminar «${goal.title}»?${kids.length || myTasks.length ? " Sus objetivos más pequeños y sus tareas se conservan." : ""}`}
          onConfirm={async () => { const r = await run(() => deleteGoalAction(goal.id)); if (r?.ok) onClose(); }}>Eliminar</ConfirmButton>
      </div>
    </Shell>
  );
}
