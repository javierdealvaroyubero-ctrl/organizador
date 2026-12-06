"use client";

import { useState } from "react";
import { CalendarOff, Dumbbell, GraduationCap, Star, Target } from "lucide-react";
import clsx from "clsx";
import { formatMinutes } from "@/lib/dates";
import { colorFor } from "@/lib/colors";
import type { CalResult } from "@/server/calendar";
import { markHolidayAction, setDoneAction } from "@/app/calendar-actions";
import { CheckBox, QuickAddTask, TaskList } from "../Tasks";
import { useHydrated } from "../useHydrated";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GoalRow } from "../goals/GoalRow";
import type { GoalItem } from "../goals/types";
import type { Cat, LinkedTask, Occurrence, Subj } from "./types";

/** Actividad con casilla para completarla (las clases y lo cancelado no se completan). */
export function OccurrenceRow({ o, categories, subjects, run, onOpen }: {
  o: Occurrence; categories: Cat[]; subjects: Subj[]; run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>; onOpen?: () => void;
}) {
  const isClass = o.locked || categories.find((c) => c.id === o.categoryId)?.key === "colegio";
  return (
    <div className="flex items-center gap-2.5">
      {!isClass && !o.cancelled ? (
        <CheckBox checked={o.done} label={o.done ? `Marcar «${o.title}» como pendiente` : `Completar «${o.title}»`} onClick={() => run(() => setDoneAction(o.key, !o.done))} />
      ) : <span className="w-[22px] flex-none" />}
      <span className="w-1 self-stretch rounded" style={{ background: colorFor(o, categories, subjects) }} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left" disabled={!onOpen}>
        <span className={clsx("block truncate text-sm font-medium", (o.done || o.cancelled) && "text-muted line-through")}>{o.title}</span>
        <span className="text-xs text-muted">{formatMinutes(o.startMin)}–{formatMinutes(o.startMin + o.durationMin)}{o.cancelled ? " · Cancelada" : ""}</span>
      </button>
    </div>
  );
}

/** Resumen del día: progreso, prioridades, tareas, estudio y entrenos, y festivo. */
export function DaySummary({ date, occurrences, tasks, categories, subjects, isHoliday, run, busy, onOpen, goals = [] }: {
  date: string; occurrences: Occurrence[]; tasks: LinkedTask[]; categories: Cat[]; subjects: Subj[]; isHoliday: boolean;
  run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>; busy: boolean; onOpen: (key: string) => void; goals?: GoalItem[];
}) {
  const ready = useHydrated();
  const router = useRouter();
  const [holidayName, setHolidayName] = useState("");
  const [askHoliday, setAskHoliday] = useState(false);
  const key = (k: string) => categories.find((c) => c.key === k)?.id;
  const active = occurrences.filter((o) => !o.cancelled);
  const completable = active.filter((o) => !o.locked && o.categoryId !== key("colegio"));
  const done = completable.filter((o) => o.done).length + tasks.filter((t) => t.done).length;
  const total = completable.length + tasks.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const study = occurrences.filter((o) => o.categoryId === key("estudio"));
  const training = occurrences.filter((o) => o.categoryId === key("entreno"));
  const priorities = tasks.filter((t) => t.priority === "alta" && !t.done);
  const hasClasses = occurrences.some((o) => o.categoryId === key("colegio") && !o.cancelled);
  const card = "flex flex-col gap-2.5 rounded-2xl border border-line bg-white p-4";
  const h = "flex items-center gap-2 text-[14px] font-semibold";

  return (
    <div className="flex flex-col gap-3" data-testid="day-summary">
      <section className={card} aria-labelledby="d-prog">
        <h2 id="d-prog" className="text-[14px] font-semibold">Progreso del día</h2>
        <div className="flex items-baseline gap-2"><span className="text-3xl font-bold" data-testid="day-progress">{done}</span><span className="text-sm text-muted">de {total} completadas</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-[#eeeef2]"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
      </section>
      {priorities.length > 0 && (
        <section className={card} aria-labelledby="d-prio">
          <h2 id="d-prio" className={h}><Star size={16} className="text-amber-500" aria-hidden />Prioridades</h2>
          <ul className="list-disc pl-5 text-sm">{priorities.map((t) => <li key={t.id}>{t.title}</li>)}</ul>
        </section>
      )}
      <section className={card} aria-labelledby="d-tareas">
        <h2 id="d-tareas" className="text-[14px] font-semibold">Tareas</h2>
        <TaskList tasks={tasks} />
        <QuickAddTask dueDate={date} label="Nueva tarea para este día" placeholder="Añadir una tarea y pulsar Intro" />
      </section>
      <section className={card} aria-labelledby="d-estudio">
        <h2 id="d-estudio" className={h}><GraduationCap size={16} aria-hidden />Sesiones de estudio</h2>
        {study.length ? study.map((o) => <OccurrenceRow key={o.key} o={o} categories={categories} subjects={subjects} run={run} onOpen={() => onOpen(o.key)} />)
          : <p className="text-sm text-muted">Ninguna este día.</p>}
      </section>
      <section className={card} aria-labelledby="d-entreno">
        <h2 id="d-entreno" className={h}><Dumbbell size={16} aria-hidden />Entrenamientos</h2>
        {training.length ? training.map((o) => <OccurrenceRow key={o.key} o={o} categories={categories} subjects={subjects} run={run} onOpen={() => onOpen(o.key)} />)
          : <p className="text-sm text-muted">Ninguno este día.</p>}
      </section>
      <section className={card} aria-labelledby="d-obj">
        <h2 id="d-obj" className={h}><Target size={16} aria-hidden />Objetivos del día</h2>
        {goals.filter((g) => g.level === "diario").map((g) => <GoalRow key={g.id} g={g} run={run} onOpen={() => router.push(`/objetivos?vista=diario&fecha=${date}&objetivo=${g.id}`)} />)}
        {goals.some((g) => g.level === "semanal") && <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted">De la semana</p>}
        {goals.filter((g) => g.level === "semanal").map((g) => <GoalRow key={g.id} g={g} run={run} onOpen={() => router.push(`/objetivos?vista=semanal&fecha=${date}&objetivo=${g.id}`)} />)}
        {!goals.length && <p className="text-[13px] text-muted">Sin objetivos para este día ni para su semana.</p>}
        <Link href={`/objetivos?vista=diario&fecha=${date}`} className="self-start text-sm font-medium text-indigo-700">Gestionar objetivos</Link>
      </section>
      {!isHoliday && (
        <section className={card} aria-labelledby="d-fest">
          <h2 id="d-fest" className={h}><CalendarOff size={16} aria-hidden />¿No hay clase este día?</h2>
          {!askHoliday ? (
            <button className="btn self-start" onClick={() => setAskHoliday(true)} disabled={!ready}>Marcar como festivo</button>
          ) : (
            <form className="flex flex-col gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const r = await run(() => markHolidayAction(date, holidayName));
              if (r?.ok) setAskHoliday(false);
            }}>
              <input className="input" placeholder="Nombre (opcional), p. ej. Inmaculada" aria-label="Nombre del festivo" value={holidayName} onChange={(e) => setHolidayName(e.target.value)} maxLength={100} />
              <p className="text-xs text-muted">{hasClasses ? "Se cancelarán solo las clases de este día. El horario escolar sigue igual el resto de semanas." : "Este día no tiene clases; se marcará como festivo."}</p>
              <div className="flex gap-2">
                <button className="btn btn-primary" disabled={busy || !ready}>Marcar festivo</button>
                <button type="button" className="btn" onClick={() => setAskHoliday(false)}>Cancelar</button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
