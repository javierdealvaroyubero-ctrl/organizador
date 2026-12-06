"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Toast } from "../calendar/Toast";
import { useCalendarMutation } from "../calendar/useCalendarMutation";
import { GoalRow } from "./GoalRow";
import type { GoalItem } from "./types";

/** Tarjetas de Inicio: objetivos de hoy y de la semana, con su progreso real. */
export function HomeGoals({ goals, today, monday }: { goals: GoalItem[]; today: string; monday: string }) {
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const router = useRouter();
  const card = (title: string, id: string, list: GoalItem[], vista: string, fecha: string, empty: string) => (
    <section className="card flex flex-col gap-3" aria-labelledby={id}>
      <div className="flex items-center justify-between">
        <h2 id={id} className="text-[15px] font-semibold">{title}</h2>
        <Link href={`/objetivos?vista=${vista}&fecha=${fecha}`} className="text-sm font-medium text-indigo-700">Ver todos</Link>
      </div>
      {list.length ? list.map((g) => <GoalRow key={g.id} g={g} run={run} onOpen={() => router.push(`/objetivos?vista=${g.level}&fecha=${g.periodStart}&objetivo=${g.id}`)} />)
        : <p className="text-sm text-muted">{empty}</p>}
    </section>
  );
  return (
    <>
      {card("Objetivos de hoy", "h-obj-hoy", goals.filter((g) => g.level === "diario" && g.periodStart === today), "diario", today, "Sin objetivos para hoy.")}
      {card("Objetivos de la semana", "h-obj-semana", goals.filter((g) => g.level === "semanal" && g.periodStart === monday), "semanal", monday, "Sin objetivos esta semana.")}
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </>
  );
}
