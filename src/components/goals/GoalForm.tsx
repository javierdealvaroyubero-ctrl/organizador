"use client";

import { useMemo, useState } from "react";
import { canContain, LEVEL_LABEL, LEVELS, periodLabel, periodStartOf, type GoalLevel, type GoalMetric } from "@/lib/goals";
import type { CalResult } from "@/server/calendar";
import { createGoalAction, updateGoalAction } from "@/app/goal-actions";
import { fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import type { Cat, Subj } from "../calendar/types";
import { METRIC_LABEL, type GoalItem, type GoalOption } from "./types";

export type GoalDraft = { level: GoalLevel; date: string; parentId?: string | null };

/** Crear o editar un objetivo. Al crear se elige el periodo; al editar, el nivel no cambia. */
export function GoalForm({ draft, goal, options, categories, subjects, today, run, onClose, onSaved }: {
  draft?: GoalDraft; goal?: GoalItem; options: GoalOption[]; categories: Cat[]; subjects: Subj[]; today: string;
  run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>; onClose: () => void; onSaved?: (id?: string) => void;
}) {
  const ready = useHydrated();
  const [level, setLevel] = useState<GoalLevel>(goal?.level ?? draft?.level ?? "semanal");
  const [date, setDate] = useState(goal?.periodStart ?? draft?.date ?? today);
  const [title, setTitle] = useState(goal?.title ?? "");
  const [measurable, setMeasurable] = useState(goal?.measurable ?? false);
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? "horas");
  const [target, setTarget] = useState(goal?.target ? String(Number(goal.target)) : "");
  const [unit, setUnit] = useState(goal?.unit ?? "");
  const [categoryId, setCategoryId] = useState(goal?.categoryId ?? (categories.find((c) => c.key === "estudio")?.id ?? ""));
  const [subjectId, setSubjectId] = useState(goal?.subjectId ?? "");
  const [parentId, setParentId] = useState(goal?.parentId ?? draft?.parentId ?? "");
  const [priority, setPriority] = useState<"alta" | "media" | "baja">(goal?.priority ?? "media");
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = date ? periodStartOf(level, date) : "";
  const parents = useMemo(() => (start ? options.filter((o) => o.id !== goal?.id && canContain(o, level, start)) : []), [options, level, start, goal?.id]);
  const parentValid = !parentId || parents.some((p) => p.id === parentId);
  const usesCategory = measurable && (metric === "horas" || metric === "sesiones");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = target.trim() ? Number(target.replace(",", ".")) : null;
    if (measurable && (num == null || !Number.isFinite(num) || num <= 0)) return setError("Indica la meta: un número mayor que 0.");
    const common = {
      title, measurable, metric: measurable ? metric : ("manual" as const), target: measurable ? num : null,
      unit: measurable && metric === "manual" ? unit.trim() || null : null,
      categoryId: usesCategory ? categoryId || null : null, subjectId: measurable && metric !== "tareas" ? subjectId || null : null,
      parentId: parentValid ? parentId || null : null, priority, deadline: deadline || null, notes: notes.trim() || null,
    };
    setBusy(true);
    const r = await run(() => (goal ? updateGoalAction(goal.id, { ...common, date }) : createGoalAction({ ...common, level, date })));
    setBusy(false);
    if (r?.ok) { onSaved?.(r.id); onClose(); } else if (r) setError(r.error);
  };

  return (
    <>
      <button aria-label="Cerrar" tabIndex={-1} onClick={onClose} className="fixed inset-0 z-[60] bg-black/30" />
      <div role="dialog" aria-modal="true" aria-labelledby="goal-form-title"
        className="fixed inset-x-0 bottom-0 z-[61] flex max-h-[92dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-auto md:top-1/2 md:left-1/2 md:w-[540px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-line px-5 py-3.5"><h2 id="goal-form-title" className="text-[17px] font-semibold">{goal ? "Editar objetivo" : "Nuevo objetivo"}</h2></div>
          <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-4">
            <label className={fieldLabel}>Objetivo
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="p. ej. Estudiar 10 horas de Matemáticas" maxLength={200} autoFocus />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={fieldLabel}>Tipo
                <select className="input" value={level} disabled={!!goal} onChange={(e) => setLevel(e.target.value as GoalLevel)}>
                  {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                </select>
              </label>
              <label className={fieldLabel}>{level === "diario" ? "Día" : "Cualquier día del periodo"}
                <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
            </div>
            {start && <p className="-mt-2 text-xs text-muted">Periodo: {periodLabel(level, start, today)}</p>}

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={measurable} onChange={(e) => setMeasurable(e.target.checked)} className="size-4 accent-indigo-600" />
              Se puede medir (horas, sesiones, tareas o un número)
            </label>
            {measurable && (
              <div className="flex flex-col gap-3 rounded-xl bg-[#f6f6f9] p-3">
                <label className={fieldLabel}>Cómo se mide
                  <select className="input" value={metric} onChange={(e) => setMetric(e.target.value as GoalMetric)}>
                    {(Object.keys(METRIC_LABEL) as GoalMetric[]).map((m) => <option key={m} value={m}>{METRIC_LABEL[m]}</option>)}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className={fieldLabel}>Meta
                    <input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={metric === "horas" ? "p. ej. 10" : "p. ej. 5"} />
                  </label>
                  {metric === "manual" ? (
                    <label className={fieldLabel}>Unidad
                      <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="p. ej. páginas" maxLength={30} />
                    </label>
                  ) : <div className="flex items-end pb-2.5 text-sm text-muted">{metric === "horas" ? "horas" : metric === "sesiones" ? "sesiones" : "tareas"}</div>}
                </div>
                {usesCategory && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className={fieldLabel}>Categoría
                      <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                        <option value="">Solo lo ligado al objetivo</option>
                        {categories.filter((c) => !["festivo", "viaje"].includes(c.key)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </label>
                    <label className={fieldLabel}>Asignatura
                      <select className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                        <option value="">Cualquiera</option>
                        {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </label>
                  </div>
                )}
                <p className="text-xs text-muted">
                  {metric === "manual" ? "Apuntarás tú el avance desde el objetivo."
                    : metric === "tareas" ? "Cuenta las tareas de este objetivo que completes."
                      : "Se calcula solo con lo que marques como hecho en el calendario dentro del periodo."}
                </p>
              </div>
            )}

            <label className={fieldLabel}>Forma parte de (opcional)
              <select className="input" value={parentValid ? parentId : ""} onChange={(e) => setParentId(e.target.value)}>
                <option value="">Ninguno</option>
                {parents.map((p) => <option key={p.id} value={p.id}>{LEVEL_LABEL[p.level]} · {p.title}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={fieldLabel}>Prioridad
                <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as "alta" | "media" | "baja")}>
                  <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
                </select>
              </label>
              <label className={fieldLabel}>Fecha límite (opcional)
                <input type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </label>
            </div>
            <label className={fieldLabel}>Notas (opcional)
              <textarea className="input h-20 py-2" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" disabled={busy || !ready}>{busy ? "Guardando…" : goal ? "Guardar cambios" : "Crear objetivo"}</button>
          </div>
        </form>
      </div>
    </>
  );
}
