"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ListTodo, Plus, Sparkles, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { DOW_SHORT, formatMinutes, weekday } from "@/lib/dates";
import { durationLabel, DURATIONS } from "@/lib/time";
import { formatHours } from "@/lib/planner";
import type { CalResult } from "@/server/calendar";
import { applyPlanAction, deleteActivityAction, proposePlanAction, updateActivityAction } from "@/app/calendar-actions";
import { useHydrated } from "../useHydrated";
import { PRIO_LABEL, type BacklogItem, type Cat, type ProposalState } from "./types";

const PRIO_STYLE = { alta: "bg-red-100 text-red-800", media: "bg-amber-100 text-amber-800", baja: "bg-gray-200 text-gray-700" } as const;
const short = (d: string) => `${DOW_SHORT[weekday(d)].toLowerCase()} ${Number(d.slice(8))}`;

/**
 * Planificación de la semana:
 * 1) lista «Por planificar»; 2) propuesta (se ve en el calendario con borde discontinuo y se puede mover);
 * 3) aceptar (se guarda) o descartar. Si no cabe todo, explica qué falta y ayuda a decidir.
 */
export function PlanPanel({ monday, backlog, categories, proposal, setProposal, run, busy, onClose, onAdd, footer }: {
  monday: string; backlog: BacklogItem[]; categories: Cat[]; proposal: ProposalState | null;
  setProposal: (p: ProposalState | null) => void; run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>;
  busy: boolean; onClose: () => void; onAdd: () => void; footer?: React.ReactNode;
}) {
  const ready = useHydrated();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const propose = async (mode: "pendientes" | "reorganizar") => {
    setError(null);
    setLoading(true);
    try {
      const r = await proposePlanAction(monday, mode, excluded);
      if (r.ok) setProposal({ result: r.result, items: r.items, explanation: r.explanation, placements: r.result.placements, mode });
      else setError(r.error);
    } catch {
      setError("No se ha podido calcular el plan. Inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const accept = async () => {
    if (!proposal) return;
    const r = await run(() => applyPlanAction(proposal.placements.map((p) => ({ activityId: p.itemId, date: p.date, startMin: p.startMin, durationMin: p.durationMin }))));
    if (r?.ok) { setProposal(null); onClose(); }
  };

  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";
  const item = (id: string) => proposal?.items.find((i) => i.id === id);
  const toggle = (id: string) => setExcluded((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  return (
    <aside aria-label="Planificar la semana" className="fixed inset-y-0 right-0 bottom-16 z-50 flex w-full flex-col border-l border-line bg-white shadow-2xl md:bottom-0 md:w-[400px]">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Sparkles size={18} className="text-indigo-600" aria-hidden />
        <h2 className="flex-1 text-[15px] font-semibold">Planificar la semana</h2>
        <button className="btn border-transparent px-2" onClick={onClose} aria-label="Cerrar planificación"><X size={18} /></button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {!proposal && (
          <>
            <p className="text-[13px] text-muted">Busco huecos libres respetando tu horario fijo, lo que ya tienes, tu disponibilidad, los descansos, las fechas límite y las prioridades. Nada se guarda hasta que aceptes.</p>
            <section className="flex flex-col gap-2" aria-labelledby="h-backlog">
              <div className="flex items-center gap-2">
                <ListTodo size={16} aria-hidden />
                <h3 id="h-backlog" className="flex-1 text-[13.5px] font-semibold">Por planificar ({backlog.length})</h3>
                <button className="btn h-8" onClick={onAdd}><Plus size={15} aria-hidden />Añadir</button>
              </div>
              {backlog.length === 0 && <p className="rounded-xl border border-dashed border-line p-3 text-[13px] text-muted">No hay nada pendiente de colocar. Añade tareas o sesiones de estudio con «Añadir».</p>}
              <ul className="flex flex-col gap-2">
                {backlog.map((b) => (
                  <li key={b.id} className={clsx("flex flex-col gap-1.5 rounded-xl border border-line p-2.5", excluded.includes(b.id) && "opacity-55")}>
                    <div className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1 size-4 accent-indigo-600" checked={!excluded.includes(b.id)} onChange={() => toggle(b.id)} aria-label={`Incluir «${b.title}» en el plan`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium">{b.title}</div>
                        <div className="text-xs text-muted">{catName(b.categoryId)}{b.dueDate ? ` · como tarde el ${short(b.dueDate)}` : ""}</div>
                      </div>
                      <button className="flex size-7 items-center justify-center rounded-lg text-[#8a8d97] hover:bg-red-50 hover:text-red-700" aria-label={`Eliminar «${b.title}»`}
                        disabled={busy || !ready} onClick={() => run(() => deleteActivityAction(b.id))}><Trash2 size={14} /></button>
                    </div>
                    <div className="flex gap-2 pl-6">
                      <select className="input h-8 w-auto px-2 text-xs" aria-label={`Duración de «${b.title}»`} value={b.durationMin} disabled={busy || !ready}
                        onChange={(e) => run(() => updateActivityAction(b.id, { durationMin: Number(e.target.value) }))}>
                        {(DURATIONS.includes(b.durationMin) ? DURATIONS : [...DURATIONS, b.durationMin].sort((x, y) => x - y)).map((m) => <option key={m} value={m}>{durationLabel(m)}</option>)}
                      </select>
                      <select className={clsx("input h-8 w-auto px-2 text-xs font-semibold", PRIO_STYLE[b.priority])} aria-label={`Prioridad de «${b.title}»`} value={b.priority} disabled={busy || !ready}
                        onChange={(e) => run(() => updateActivityAction(b.id, { priority: e.target.value as BacklogItem["priority"] }))}>
                        {(["alta", "media", "baja"] as const).map((p) => <option key={p} value={p}>Prioridad {PRIO_LABEL[p].toLowerCase()}</option>)}
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] text-red-800">{error}</p>}
            <div className="flex flex-col gap-2">
              <button className="btn btn-primary justify-center" disabled={loading || !ready} onClick={() => propose("pendientes")}><Sparkles size={15} aria-hidden />{loading ? "Calculando…" : "Proponer plan"}</button>
              <button className="btn justify-center" disabled={loading || !ready} onClick={() => propose("reorganizar")}>Reorganizar desde ahora</button>
              <p className="text-xs text-muted">«Reorganizar» vuelve a colocar también lo planificable de esta semana que aún no has hecho (por ejemplo, si ha surgido un imprevisto).</p>
            </div>
          </>
        )}

        {proposal && (
          <>
            <div className={clsx("flex gap-2 rounded-xl p-3 text-[13px]", proposal.result.unplaced.length ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900")} role="status">
              {proposal.result.unplaced.length > 0 && <AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden />}
              <p>{proposal.explanation}</p>
            </div>
            <p className="text-xs text-muted">La propuesta se ve en el calendario con borde discontinuo. Puedes arrastrar los bloques para cambiarlos antes de aceptar.</p>
            <section aria-labelledby="h-prop" className="flex flex-col gap-1.5">
              <h3 id="h-prop" className="text-[13.5px] font-semibold">Propuesta ({proposal.placements.length})</h3>
              <ul className="flex flex-col gap-1">
                {proposal.placements.map((p) => {
                  const it = item(p.itemId)!;
                  const moved = it.fromDate && (it.fromDate !== p.date || it.fromStartMin !== p.startMin);
                  return (
                    <li key={p.itemId} className="flex items-center gap-2 rounded-lg bg-brand-soft px-2.5 py-1.5 text-[13px]">
                      <span className="w-[86px] flex-none font-semibold text-indigo-900">{short(p.date)} · {formatMinutes(p.startMin)}</span>
                      <span className="min-w-0 flex-1 truncate">{it.title}</span>
                      <span className="text-xs text-muted">{durationLabel(p.durationMin)}</span>
                      {moved && <span className="sr-only">(antes: {short(it.fromDate!)} {formatMinutes(it.fromStartMin!)})</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
            {proposal.result.unplaced.length > 0 && (
              <section aria-labelledby="h-noplace" className="flex flex-col gap-2">
                <h3 id="h-noplace" className="text-[13.5px] font-semibold">No caben ({proposal.result.unplaced.length})</h3>
                <ul className="flex flex-col gap-1.5">
                  {proposal.result.unplaced.map((u) => {
                    const it = item(u.itemId)!;
                    return (
                      <li key={u.itemId} className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-[13px]">
                        <div className="flex items-center gap-2"><span className="min-w-0 flex-1 font-medium">{it.title}</span>
                          <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-semibold", PRIO_STYLE[it.priority])}>{PRIO_LABEL[it.priority]}</span></div>
                        <div className="text-xs text-muted">{durationLabel(it.durationMin)} · {u.reason}</div>
                      </li>
                    );
                  })}
                </ul>
                <div className="rounded-xl bg-[#f6f6f8] p-3 text-[13px]">
                  <p className="font-medium">Para decidir qué priorizar:</p>
                  <ul className="mt-1 list-disc pl-5 text-[#3b3e47]">
                    <li>Lo de prioridad baja puede esperar a la semana que viene: déjalo fuera del plan.</li>
                    <li>Acorta alguna sesión o cambia su prioridad en «Por planificar».</li>
                    <li>Si te viene bien, amplía tu disponibilidad o el máximo diario en <Link className="text-indigo-700 underline" href="/configuracion">Configuración</Link>.</li>
                  </ul>
                  <p className="mt-1 text-xs text-muted">Necesitas {formatHours(proposal.result.stats.neededMin)}; quedan libres {formatHours(proposal.result.stats.availableMin)} en tu disponibilidad.</p>
                </div>
              </section>
            )}
            <div className="flex gap-2">
              <button className="btn btn-primary flex-1 justify-center" disabled={busy || !ready || !proposal.placements.length} onClick={accept}>Aceptar plan</button>
              <button className="btn flex-1 justify-center" onClick={() => setProposal(null)}>Descartar</button>
            </div>
          </>
        )}
      </div>
      {footer && <div className="border-t border-line p-2">{footer}</div>}
    </aside>
  );
}

