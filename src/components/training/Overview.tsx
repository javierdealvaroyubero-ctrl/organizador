"use client";

import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, Dumbbell, Flame, Plus } from "lucide-react";
import { DOW_SHORT, formatMinutes, longDate, weekday } from "@/lib/dates";
import { minutesText } from "@/lib/training";
import { GoalRow } from "../goals/GoalRow";
import type { GoalItem } from "../goals/types";
import { card, h2, NoSports, type Common, type Overview as Data } from "./TrainingApp";
import { SessionCard } from "./History";

const STATUS = {
  fresco: { label: "Listo", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  recuperando: { label: "Recuperándose", cls: "bg-amber-50 text-amber-900 ring-amber-200" },
  cargado: { label: "Cargado", cls: "bg-red-50 text-red-800 ring-red-200" },
} as const;

export function Overview({ data, goals, sports, run, busy, today }: Common & { data: Data; goals: GoalItem[] }) {
  if (!sports.length) return <NoSports />;
  const diff = data.minutes - data.prevMinutes;
  const pending = data.planned.filter((p) => !p.logged && !p.done);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className={clsx(card, "lg:col-span-3")} aria-labelledby="h-semana">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="h-semana" className={h2}>Esta semana</h2>
          <span className="text-xs text-muted">{longDate(data.monday)} – {longDate(data.sunday)}</span>
          <span className="flex-1" />
          <Link className="btn btn-primary" href="/entrenamientos?tab=registrar"><Plus size={15} aria-hidden />Registrar entrenamiento</Link>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Entrenamientos" value={String(data.week.length)} testId="week-sessions" />
          <Stat label="Tiempo" value={minutesText(data.minutes)} hint={data.prevMinutes || data.minutes ? `${diff >= 0 ? "+" : "−"}${Math.abs(diff)} min que la semana pasada` : undefined} />
          <Stat label="Racha" value={`${data.streak} ${data.streak === 1 ? "semana" : "semanas"}`} icon={<Flame size={16} className="text-orange-500" aria-hidden />} hint="Semanas seguidas entrenando" />
        </div>
        <div className="flex gap-1.5" aria-label="Días con entrenamiento">
          {DOW_SHORT.map((d, i) => {
            const did = data.week.some((s) => weekday(s.date) === i);
            const plan = data.planned.some((p) => weekday(p.date) === i);
            return (
              <div key={d} className={clsx("flex flex-1 flex-col items-center gap-1 rounded-lg py-1.5 text-[11px]", did ? "bg-emerald-100 font-semibold text-emerald-900" : plan ? "bg-[#f1f1f6] text-[#3b3e47]" : "text-muted")}>
                {d}{did ? <CheckCircle2 size={14} aria-label="entrenado" /> : plan ? <Dumbbell size={13} aria-label="previsto" /> : <span className="h-3.5" />}
              </div>
            );
          })}
        </div>
      </section>

      <section className={card} aria-labelledby="h-previstos">
        <h2 id="h-previstos" className={h2}>Previstos en el calendario</h2>
        {data.planned.length ? (
          <ul className="flex flex-col gap-2">
            {data.planned.map((p) => (
              <li key={p.key} className="flex items-center gap-2 text-sm">
                <span className="w-20 flex-none text-xs text-muted">{DOW_SHORT[weekday(p.date)]} {formatMinutes(p.startMin)}</span>
                <span className={clsx("min-w-0 flex-1 truncate", (p.logged || p.done) && "text-muted line-through")}>{p.title}</span>
                {p.logged ? <span className="text-xs text-emerald-700">Registrado</span>
                  : <Link className="btn h-8" href={`/entrenamientos?tab=registrar&occ=${encodeURIComponent(p.key)}&fecha=${p.date}`}>Registrar</Link>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">No hay entrenamientos en el calendario esta semana. Ponlos con horario fijo en «Rutinas» o «Deportes», o pide un plan a la IA.</p>}
        {pending.length > 0 && <p className="text-xs text-muted">Te quedan {pending.length} por hacer esta semana.</p>}
        <Link className="text-sm text-indigo-700 underline" href="/calendario">Abrir el calendario</Link>
      </section>

      <section className={card} aria-labelledby="h-recuperacion">
        <h2 id="h-recuperacion" className={h2}>Recuperación muscular</h2>
        <ul className="grid grid-cols-2 gap-1.5">
          {data.recovery.map((r) => (
            <li key={r.group} className={clsx("flex flex-col rounded-lg px-2.5 py-1.5 text-xs ring-1", STATUS[r.status].cls)} data-testid="recovery">
              <span className="font-semibold">{r.group}</span>
              <span>{STATUS[r.status].label}{r.days != null ? ` · ${r.days === 0 ? "hoy" : r.days === 1 ? "ayer" : `hace ${r.days} días`}` : ""}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">Orientativo, según tus series de gimnasio: deja 48 h antes de volver a cargar el mismo grupo muscular.</p>
      </section>

      <section className={card} aria-labelledby="h-objetivos">
        <h2 id="h-objetivos" className={h2}>Objetivos de entreno</h2>
        {goals.length ? goals.map((g) => <GoalRow key={g.id} g={g} run={run} onOpen={() => { window.location.href = `/objetivos?vista=${g.level}&fecha=${g.periodStart}&objetivo=${g.id}`; }} />)
          : <p className="text-sm text-muted">Crea en «Objetivos» uno de categoría Entreno (p. ej. «Entrenar 4 veces esta semana» midiendo sesiones): tus entrenamientos registrados cuentan solos.</p>}
        <Link className="text-sm text-indigo-700 underline" href="/objetivos">Ir a objetivos</Link>
        <p className="text-xs text-muted">Las marcas por ejercicio (p. ej. 60 kg en press banca) se ponen en «Progreso».</p>
      </section>

      <section className={clsx(card, "lg:col-span-3")} aria-labelledby="h-recientes">
        <h2 id="h-recientes" className={h2}>Entrenamientos de esta semana</h2>
        {data.week.length ? <div className="grid gap-3 md:grid-cols-2">{data.week.map((s) => <SessionCard key={s.id} s={s} sports={sports} run={run} busy={busy} today={today} />)}</div>
          : <p className="text-sm text-muted">Aún no has registrado ninguno esta semana.</p>}
      </section>
    </div>
  );
}

function Stat({ label, value, hint, icon, testId }: { label: string; value: string; hint?: string; icon?: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-xl bg-[#f6f6f9] p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="flex items-center gap-1 text-lg font-bold leading-tight tracking-tight sm:text-xl" data-testid={testId}>{icon}{value}</p>
      {hint && <p className="text-[11px] text-muted">{hint}</p>}
    </div>
  );
}
