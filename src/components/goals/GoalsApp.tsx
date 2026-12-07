"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ClipboardCheck, Plus } from "lucide-react";
import clsx from "clsx";
import { LEVEL_LABEL, LEVEL_PLURAL, LEVELS, periodLabel, periodStartOf, shiftPeriod, type GoalLevel } from "@/lib/goals";
import { PageHeader } from "../PageHeader";
import { Toast } from "../calendar/Toast";
import { useCalendarMutation } from "../calendar/useCalendarMutation";
import type { Cat, Subj } from "../calendar/types";
import { GoalForm, type GoalDraft } from "./GoalForm";
import { GoalPanel } from "./GoalPanel";
import { GoalRow } from "./GoalRow";
import type { GoalActivity, GoalItem, GoalOption, GoalTask } from "./types";

export type GoalsView = "resumen" | GoalLevel;

/** Pantalla de objetivos: resumen de los periodos actuales o lista de un nivel con navegación por periodos. */
export function GoalsApp({ view, anchor, today, picked, all, options, tasks, activities, categories, subjects, initialOpen }: {
  view: GoalsView; anchor: string; today: string; picked: GoalItem[]; all: GoalItem[]; options: GoalOption[];
  tasks: GoalTask[]; activities: GoalActivity[]; categories: Cat[]; subjects: Subj[]; initialOpen: string | null;
}) {
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [form, setForm] = useState<{ draft?: GoalDraft; edit?: GoalItem } | null>(null);
  useEffect(() => { setOpenId(initialOpen); }, [initialOpen]);
  const open = openId ? all.find((g) => g.id === openId) : undefined;
  const close = useCallback(() => setOpenId(null), []);
  const href = (v: GoalsView, f: string) => `/objetivos?vista=${v}&fecha=${f}`;
  const parentTitle = (g: GoalItem) => (g.parentId ? all.find((x) => x.id === g.parentId)?.title : undefined);
  const row = (g: GoalItem) => <GoalRow key={g.id} g={g} run={run} onOpen={() => setOpenId(g.id)} context={parentTitle(g) ? `De «${parentTitle(g)}»` : undefined} />;

  return (
    <>
      <PageHeader title="Objetivos" subtitle="Diarios, semanales, mensuales y anuales, conectados entre sí">
        <Link href={`/objetivos/revision?semana=${periodStartOf("semanal", today)}`} className="btn"><ClipboardCheck size={15} aria-hidden />Revisión semanal</Link>
        <button className="btn btn-primary" onClick={() => setForm({ draft: { level: view === "resumen" ? "semanal" : view, date: view === "resumen" ? today : anchor } })}>
          <Plus size={15} aria-hidden />Nuevo objetivo
        </button>
      </PageHeader>

      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-line" aria-label="Tipo de objetivos">
        {(["resumen", ...LEVELS] as GoalsView[]).map((v) => (
          <Link key={v} href={href(v, v === "resumen" ? today : periodStartOf(v as GoalLevel, view === "resumen" ? today : anchor))}
            aria-current={v === view ? "page" : undefined}
            className={clsx("whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium", v === view ? "bg-brand text-white" : "text-[#3b3e47] hover:bg-[#f4f4f7]")}>
            {v === "resumen" ? "Resumen" : LEVEL_PLURAL[v as GoalLevel]}
          </Link>
        ))}
      </nav>

      {view === "resumen" ? (
        <div className="grid gap-4 md:grid-cols-2">
          {LEVELS.map((lvl) => {
            const start = periodStartOf(lvl, today);
            const list = picked.filter((g) => g.level === lvl && g.periodStart === start);
            const doneN = list.filter((g) => g.progress.achieved).length;
            return (
              <section key={lvl} className="card flex flex-col gap-3" aria-labelledby={`h-${lvl}`}>
                <div className="flex items-center gap-2">
                  <h2 id={`h-${lvl}`} className="flex-1 text-[15px] font-semibold">{periodLabel(lvl, start, today)}</h2>
                  {list.length > 0 && <span className="text-xs text-muted">{doneN} de {list.length} cumplidos</span>}
                  <button className="btn h-8 px-2" aria-label={`Añadir objetivo ${LEVEL_LABEL[lvl].toLowerCase()}`} onClick={() => setForm({ draft: { level: lvl, date: today } })}><Plus size={15} /></button>
                </div>
                {list.length ? list.map(row) : <p className="text-sm text-muted">Sin objetivos {LEVEL_PLURAL[lvl].toLowerCase()}.</p>}
                <Link href={href(lvl, start)} className="self-start text-sm font-medium text-indigo-700">Ver {LEVEL_PLURAL[lvl].toLowerCase()}</Link>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="card flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Link className="btn px-2" href={href(view, shiftPeriod(view, anchor, -1))} aria-label="Periodo anterior"><ChevronLeft size={16} /></Link>
            <h2 className="min-w-0 flex-1 text-center text-[15px] font-semibold" data-testid="period-label">{periodLabel(view, anchor, today)}</h2>
            <Link className="btn px-2" href={href(view, shiftPeriod(view, anchor, 1))} aria-label="Periodo siguiente"><ChevronRight size={16} /></Link>
          </div>
          {anchor !== periodStartOf(view, today) && <Link className="self-center text-sm font-medium text-indigo-700" href={href(view, periodStartOf(view, today))}>Ir al actual</Link>}
          {picked.length ? (
            <div className="flex flex-col gap-3.5">{picked.map(row)}</div>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted">No hay objetivos {LEVEL_PLURAL[view].toLowerCase()} en este periodo.</p>
              <button className="btn" onClick={() => setForm({ draft: { level: view, date: anchor } })}><Plus size={15} aria-hidden />Añadir uno</button>
            </div>
          )}
        </section>
      )}

      {open && (
        <GoalPanel goal={open} all={all} tasks={tasks} activities={activities} categories={categories} subjects={subjects} today={today}
          run={run} busy={busy} onClose={close} onOpen={setOpenId} onEdit={() => setForm({ edit: open })} onAddChild={(d) => setForm({ draft: d })} />
      )}
      {form && (
        <GoalForm draft={form.draft} goal={form.edit} options={options} categories={categories} subjects={subjects} today={today}
          run={run} onClose={() => setForm(null)} />
      )}
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </>
  );
}
