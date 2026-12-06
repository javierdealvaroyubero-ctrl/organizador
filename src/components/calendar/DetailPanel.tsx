"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Lock, RotateCcw, Trash2, X } from "lucide-react";
import clsx from "clsx";
import { DOW_SHORT, formatMinutes, longDate } from "@/lib/dates";
import { durationLabel, DURATIONS, parseTime, timeValue } from "@/lib/time";
import { colorFor } from "@/lib/colors";
import { ink, tint } from "@/lib/defaults";
import type { CalResult } from "@/server/calendar";
import {
  cancelOccurrenceAction, deleteActivityAction, deleteSeriesAction, editOccurrenceAction,
  restoreOccurrenceAction, setDoneAction, updateActivityAction,
} from "@/app/calendar-actions";
import { CheckBox, QuickAddTask, TaskList } from "../Tasks";
import { useHydrated } from "../useHydrated";
import { KIND_LABEL, type ActivityMeta, type AllDayItem, type Cat, type LinkedTask, type Occurrence, type Prefs, type Subj } from "./types";

export type SeriesInfo = { id: string; weekdays: number[]; startsOn: string; endsOn: string | null; notes: string | null };
type Run = (fn: () => Promise<CalResult>) => Promise<CalResult | null>;

function Shell({ children, onClose, badge, footer }: { children: React.ReactNode; onClose: () => void; badge: React.ReactNode; footer?: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <button aria-label="Cerrar" tabIndex={-1} onClick={onClose} className="fixed inset-0 z-40 bg-black/25 md:bg-black/10" />
      <aside aria-label="Detalles de la actividad" className="fixed inset-y-0 right-0 bottom-16 z-50 flex w-full flex-col bg-white shadow-2xl md:bottom-0 md:w-[420px]">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          {badge}
          <span className="flex-1" />
          <button className="btn border-transparent px-2" onClick={onClose} aria-label="Cerrar detalles"><X size={18} /></button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t border-line p-2">{footer}</div>}
      </aside>
    </>
  );
}

const label = "flex flex-col gap-1 text-[12.5px] font-medium text-[#3b3e47]";

/** Botón que pide una segunda pulsación antes de borrar. */
function ConfirmButton({ children, confirm, onConfirm, disabled }: { children: React.ReactNode; confirm: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-2 text-[13px] text-red-800">
      {confirm}
      <button className="btn btn-danger h-8" disabled={disabled} onClick={onConfirm}>Sí, eliminar</button>
      <button className="btn h-8" onClick={() => setArmed(false)}>No</button>
    </span>
  ) : (
    <button className="btn btn-danger" disabled={disabled} onClick={() => setArmed(true)}><Trash2 size={15} aria-hidden />{children}</button>
  );
}

export function OccurrencePanel({ occ, all, categories, subjects, prefs, meta, series, tasks, run, busy, onClose, onRekey, footer }: {
  occ: Occurrence; all: Occurrence[]; categories: Cat[]; subjects: Subj[]; prefs: Prefs;
  meta?: ActivityMeta; series?: SeriesInfo; tasks: LinkedTask[]; run: Run; busy: boolean; onClose: () => void;
  /** «Este y los siguientes» crea una serie nueva: el panel sigue mostrando la misma actividad. */
  onRekey: (key: string) => void;
  footer?: React.ReactNode;
}) {
  const ready = useHydrated();
  const isSeries = occ.source === "series";
  const cat = categories.find((c) => c.id === occ.categoryId);
  const color = colorFor(occ, categories, subjects);
  const isClass = occ.locked || cat?.key === "colegio";
  const completable = !occ.cancelled && !isClass;

  const init = {
    title: occ.title, date: occ.date, start: timeValue(occ.startMin), duration: occ.durationMin,
    categoryId: occ.categoryId, subjectId: occ.subjectId ?? "", notes: (isSeries ? series?.notes : meta?.notes) ?? "",
    priority: meta?.priority ?? "media", dueDate: meta?.dueDate ?? "",
    weekdays: series?.weekdays ?? [], endsOn: series?.endsOn ?? "",
  };
  const [f, setF] = useState(init);
  const [scope, setScope] = useState<"one" | "future">("one");
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const changed = (k: keyof typeof f) => JSON.stringify(f[k]) !== JSON.stringify(init[k]);
  const dirty = (Object.keys(f) as (keyof typeof f)[]).some(changed);
  const seriesOnly = isSeries && (["categoryId", "subjectId", "notes", "weekdays", "endsOn"] as const).some(changed);
  const effScope = seriesOnly ? "future" : scope;
  const durations = DURATIONS.includes(f.duration) ? DURATIONS : [...DURATIONS, f.duration].sort((a, b) => a - b);

  const save = async () => {
    setError(null);
    const startMin = parseTime(f.start, prefs.dayStartMin, prefs.dayEndMin);
    if (startMin == null) { setError("Hora no válida."); return; }
    let r: CalResult | null;
    if (isSeries) {
      const changes: Record<string, unknown> = {};
      if (changed("title")) changes.title = f.title;
      if (changed("date")) changes.date = f.date;
      if (changed("start")) changes.startMin = startMin;
      if (changed("duration")) changes.durationMin = f.duration;
      if (changed("categoryId")) changes.categoryId = f.categoryId;
      if (changed("subjectId")) changes.subjectId = f.subjectId || null;
      if (changed("notes")) changes.notes = f.notes || null;
      if (changed("weekdays")) changes.weekdays = f.weekdays;
      if (changed("endsOn")) changes.endsOn = f.endsOn || null;
      r = await run(() => editOccurrenceAction({ seriesId: occ.seriesId!, originalDate: occ.originalDate, scope: effScope, changes }));
      if (r?.ok && effScope === "future" && r.id) onRekey(`${r.id}@${changes.date ?? occ.originalDate}`);
    } else {
      r = await run(() => updateActivityAction(occ.key, {
        title: f.title, date: f.date, startMin, durationMin: f.duration, categoryId: f.categoryId,
        subjectId: f.subjectId || null, notes: f.notes || null,
        ...(occ.kind === "planificable" ? { priority: f.priority, dueDate: f.dueDate || null } : {}),
      }));
    }
    if (r && !r.ok) setError(r.error);
  };

  const act = async (fn: () => Promise<CalResult>, close = false) => {
    setError(null);
    const r = await run(fn);
    if (r?.ok && close) onClose();
    else if (r && !r.ok) setError(r.error);
  };

  const others = occ.conflictWith.map((k) => all.find((o) => o.key === k)).filter(Boolean) as Occurrence[];
  const subject = subjects.find((s) => s.id === occ.subjectId);

  return (
    <Shell onClose={onClose} footer={footer} badge={<>
      <span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: tint(color), color: ink(color) }}>
        {occ.locked && subject ? `Clase · ${subject.name}` : cat?.name}
      </span>
      <span className="rounded-full border border-line px-2.5 py-1 text-xs">{KIND_LABEL[occ.kind]}</span>
    </>}>
      <div className="flex items-start gap-3">
        {completable && (
          <span className="mt-1"><CheckBox checked={occ.done} label={occ.done ? "Marcar como pendiente" : "Marcar como hecha"} onClick={() => act(() => setDoneAction(occ.key, !occ.done))} /></span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className={clsx("text-lg font-semibold leading-snug", (occ.done || occ.cancelled) && "line-through opacity-70")}>{occ.title}</h2>
          <p className="text-sm text-muted">{longDate(occ.date)} · {formatMinutes(occ.startMin)}–{formatMinutes(occ.startMin + occ.durationMin)}{occ.done ? " · Hecha" : ""}</p>
          {isSeries && series && (
            <p className="mt-0.5 text-xs text-muted">Se repite: {series.weekdays.map((d) => DOW_SHORT[d].toLowerCase()).join(", ")} · desde el {longDate(series.startsOn).toLowerCase()}{series.endsOn ? ` hasta el ${longDate(series.endsOn).toLowerCase()}` : ""}</p>
          )}
        </div>
      </div>

      {occ.cancelled && (
        <div className="flex flex-col gap-2 rounded-xl bg-[#f4f4f6] p-3 text-sm">
          <p><strong>Cancelada solo este día.</strong> {occ.cancelReason}</p>
          <button className="btn self-start" disabled={busy || !ready} onClick={() => act(() => restoreOccurrenceAction(occ.seriesId!, occ.originalDate))}><RotateCcw size={15} aria-hidden />Restaurar este día</button>
        </div>
      )}
      {others.length > 0 && (
        <p className="flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden />
          Se solapa con {others.map((o) => `${o.title} (${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)})`).join(" y ")}. No se ha movido nada: cambia la que prefieras.</p>
      )}
      {occ.locked && <p className="flex items-center gap-2 text-[13px] text-muted"><Lock size={14} aria-hidden />Horario fijo: no se arrastra. Puedes cambiarlo aquí.</p>}
      {occ.modified && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900">
          <span className="flex-1">Este día está cambiado respecto al resto de la serie.</span>
          <button className="btn h-8" disabled={busy || !ready} onClick={() => act(() => restoreOccurrenceAction(occ.seriesId!, occ.originalDate))}>Volver al horario normal</button>
        </div>
      )}

      {!occ.cancelled && (
        <section className="flex flex-col gap-3 rounded-xl border border-line p-3" aria-label="Editar">
          <label className={label}>Título<input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={200} /></label>
          <div className="grid grid-cols-3 gap-2">
            <label className={label}>Día<input type="date" className="input px-2" value={f.date} onChange={(e) => set("date", e.target.value)} /></label>
            <label className={label}>Hora<input type="time" step={900} className="input px-2" value={f.start} onChange={(e) => set("start", e.target.value)} /></label>
            <label className={label}>Duración
              <select className="input px-2" value={f.duration} onChange={(e) => set("duration", Number(e.target.value))}>
                {durations.map((m) => <option key={m} value={m}>{durationLabel(m)}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>Categoría
              <select className="input" value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                {categories.filter((c) => c.key !== "festivo").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className={label}>Asignatura
              <select className="input" value={f.subjectId} onChange={(e) => set("subjectId", e.target.value)}>
                <option value="">Ninguna</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </div>
          {occ.kind === "planificable" && (
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>Prioridad
                <select className="input" value={f.priority} onChange={(e) => set("priority", e.target.value as typeof f.priority)}>
                  <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
                </select>
              </label>
              <label className={label}>Hacerla como tarde el<input type="date" className="input" value={f.dueDate} onChange={(e) => set("dueDate", e.target.value)} /></label>
            </div>
          )}
          {isSeries && series && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-[#3b3e47]" id="panel-dias">Se repite los</span>
              <div className="flex gap-1" role="group" aria-labelledby="panel-dias">
                {DOW_SHORT.map((d, i) => (
                  <button key={d} type="button" aria-pressed={f.weekdays.includes(i)} aria-label={d}
                    onClick={() => set("weekdays", f.weekdays.includes(i) ? (f.weekdays.length > 1 ? f.weekdays.filter((x) => x !== i) : f.weekdays) : [...f.weekdays, i].sort())}
                    className={clsx("flex h-8 flex-1 items-center justify-center rounded-lg border text-[12.5px] font-semibold", f.weekdays.includes(i) ? "border-brand bg-brand text-white" : "border-line bg-white")}>{d.slice(0, 1)}</button>
                ))}
              </div>
              <label className={label}>Hasta (opcional)<input type="date" className="input" value={f.endsOn} onChange={(e) => set("endsOn", e.target.value)} /></label>
            </div>
          )}
          <label className={label}>Notas<textarea className="input h-auto min-h-16 py-2" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} /></label>

          {isSeries && dirty && (
            <fieldset className="flex flex-col gap-1.5 rounded-xl bg-brand-soft p-3 text-sm">
              <legend className="sr-only">¿A qué días se aplica el cambio?</legend>
              <span className="font-medium text-indigo-950">¿A qué días se aplica?</span>
              <label className={clsx("flex items-center gap-2", seriesOnly && "opacity-50")}>
                <input type="radio" name="scope" className="accent-indigo-600" checked={effScope === "one"} disabled={seriesOnly} onChange={() => setScope("one")} />Solo este día ({longDate(occ.originalDate).toLowerCase()})
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="scope" className="accent-indigo-600" checked={effScope === "future"} onChange={() => setScope("future")} />Este y los siguientes (los anteriores no cambian)
              </label>
              {seriesOnly && <span className="text-xs text-indigo-900">La categoría, la asignatura, los días y las notas se cambian para toda la serie desde este día.</span>}
            </fieldset>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={!dirty || busy || !ready || !f.title.trim()} onClick={save}>Guardar cambios</button>
            {dirty && <button className="btn" onClick={() => { setF(init); setError(null); }}>Descartar</button>}
          </div>
        </section>
      )}

      {!isSeries && (
        <section className="flex flex-col gap-2" aria-labelledby="h-tareas-act">
          <h3 id="h-tareas-act" className="text-[13.5px] font-semibold">Tareas de esta actividad</h3>
          {tasks.length > 0 && <TaskList tasks={tasks} />}
          <QuickAddTask activityId={occ.key} label="Nueva tarea para esta actividad" placeholder="Añadir una tarea y pulsar Intro" />
        </section>
      )}

      <section className="mt-auto flex flex-col gap-2 border-t border-line pt-3">
        {isSeries && !occ.cancelled && (
          <button className="btn self-start" disabled={busy || !ready} onClick={() => act(() => cancelOccurrenceAction(occ.seriesId!, occ.originalDate))}>Cancelar solo este día</button>
        )}
        {occ.kind === "planificable" && (
          <button className="btn self-start" disabled={busy || !ready} onClick={() => act(() => updateActivityAction(occ.key, { date: null, startMin: null }), true)}>Quitar del calendario (volver a «Por planificar»)</button>
        )}
        {isSeries ? (
          <div className="flex flex-wrap gap-2">
            <ConfirmButton disabled={busy || !ready} confirm={`¿Eliminar «${occ.title}» desde el ${longDate(occ.originalDate).toLowerCase()}? Los días anteriores se conservan.`}
              onConfirm={() => act(() => deleteSeriesAction(occ.seriesId!, occ.originalDate), true)}>Eliminar desde este día</ConfirmButton>
            <ConfirmButton disabled={busy || !ready} confirm={`¿Eliminar toda la serie «${occ.title}», también los días pasados?`}
              onConfirm={() => act(() => deleteSeriesAction(occ.seriesId!, null), true)}>Eliminar toda la serie</ConfirmButton>
          </div>
        ) : (
          <ConfirmButton disabled={busy || !ready} confirm={`¿Eliminar «${occ.title}»? Sus tareas se conservan.`} onConfirm={() => act(() => deleteActivityAction(occ.key), true)}>Eliminar</ConfirmButton>
        )}
        <p className="text-xs text-muted">Todos los cambios se pueden deshacer desde el aviso que aparece abajo.</p>
      </section>
    </Shell>
  );
}

export function AllDayPanel({ item, categories, run, busy, onClose, footer }: {
  item: AllDayItem; categories: Cat[]; run: Run; busy: boolean; onClose: () => void; footer?: React.ReactNode;
}) {
  const ready = useHydrated();
  const cat = categories.find((c) => c.id === item.categoryId);
  const isHoliday = cat?.key === "festivo";
  const [f, setF] = useState({ title: item.title, date: item.date, endDate: item.endDate });
  const [error, setError] = useState<string | null>(null);
  const dirty = f.title !== item.title || f.date !== item.date || f.endDate !== item.endDate;
  const act = async (fn: () => Promise<CalResult>, close = false) => {
    setError(null);
    const r = await run(fn);
    if (r?.ok && close) onClose();
    else if (r && !r.ok) setError(r.error);
  };
  const color = cat?.color ?? "#64748B";
  return (
    <Shell onClose={onClose} footer={footer} badge={<span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: tint(color), color: ink(color) }}>{cat?.name}</span>}>
      <div>
        <h2 className="text-lg font-semibold">{item.title}</h2>
        <p className="text-sm text-muted">Todo el día · {longDate(item.date)}{item.endDate !== item.date ? ` – ${longDate(item.endDate).toLowerCase()}` : ""}</p>
      </div>
      {isHoliday ? (
        <p className="text-sm">Ese día se cancelaron solo las clases. Si quitas el festivo, las clases vuelven a aparecer.</p>
      ) : (
        <section className="flex flex-col gap-3 rounded-xl border border-line p-3" aria-label="Editar">
          <label className={label}>Título<input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>Desde<input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label className={label}>Hasta<input type="date" className="input" value={f.endDate} min={f.date} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></label>
          </div>
          <button className="btn btn-primary self-start" disabled={!dirty || busy || !ready} onClick={() => act(() => updateActivityAction(item.id, { title: f.title, date: f.date, endDate: f.endDate }))}>Guardar cambios</button>
        </section>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="mt-auto border-t border-line pt-3">
        <ConfirmButton disabled={busy || !ready} confirm={isHoliday ? "¿Quitar el festivo y recuperar las clases de ese día?" : `¿Eliminar «${item.title}»?`}
          onConfirm={() => act(() => deleteActivityAction(item.id), true)}>{isHoliday ? "Quitar festivo" : "Eliminar"}</ConfirmButton>
      </div>
    </Shell>
  );
}
