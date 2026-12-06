"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import clsx from "clsx";
import { DOW_SHORT, formatMinutes, weekday } from "@/lib/dates";
import { durationLabel, DURATIONS, overlaps, parseTime, timeValue } from "@/lib/time";
import type { CalResult } from "@/server/calendar";
import { createActivityAction, createSeriesAction } from "@/app/calendar-actions";
import { useHydrated } from "../useHydrated";
import type { Cat, Occurrence, Prefs, Subj } from "./types";

export type Draft = { date: string; startMin: number | null; mode?: Mode };
type Mode = "puntual" | "recurrente" | "planificable";

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "puntual", label: "Una vez", hint: "Un día y una hora concretos." },
  { id: "recurrente", label: "Se repite", hint: "Los días de la semana que elijas, entre dos fechas." },
  { id: "planificable", label: "Por planificar", hint: "Algo que hay que hacer: el planificador le buscará hueco." },
];

/** Diálogo para crear una actividad: lo justo para que sea rápido. Lo demás se edita en el panel de detalles. */
export function EventDialog({ draft, categories, subjects, occurrences, prefs, run, onClose }: {
  draft: Draft; categories: Cat[]; subjects: Subj[]; occurrences: Occurrence[]; prefs: Prefs;
  run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>; onClose: () => void;
}) {
  const ready = useHydrated();
  const titleRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>(draft.mode ?? "puntual");
  const [title, setTitle] = useState("");
  const selectable = categories.filter((c) => c.key !== "festivo");
  const byKey = (k: string) => categories.find((c) => c.key === k)?.id ?? selectable[0]?.id ?? "";
  const [categoryId, setCategoryId] = useState(byKey(draft.mode === "planificable" ? "estudio" : "personal"));
  const [catTouched, setCatTouched] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [date, setDate] = useState(draft.date);
  const [start, setStart] = useState(timeValue(draft.startMin ?? 17 * 60));
  const [duration, setDuration] = useState(60);
  const [allDay, setAllDay] = useState(false);
  const [endDate, setEndDate] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([weekday(draft.date)]);
  const [endsOn, setEndsOn] = useState("");
  const [locked, setLocked] = useState(false);
  const [priority, setPriority] = useState<"alta" | "media" | "baja">("media");
  const [dueDate, setDueDate] = useState("");
  const [place, setPlace] = useState(draft.startMin != null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { titleRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const changeMode = (m: Mode) => {
    setMode(m);
    if (!catTouched) setCategoryId(byKey(m === "planificable" ? "estudio" : m === "recurrente" ? "entreno" : "personal"));
  };

  const startMin = parseTime(start, prefs.dayStartMin, prefs.dayEndMin);
  const timed = (mode === "puntual" && !allDay) || mode === "recurrente" || (mode === "planificable" && place);

  // Aviso de solape ANTES de guardar (con lo que se ve en pantalla). Guardar sigue permitido: nada se pisa.
  const clashes = useMemo(() => {
    if (!timed || startMin == null) return [];
    const active = occurrences.filter((o) => !o.cancelled);
    if (mode === "recurrente") {
      return active.filter((o) => o.date >= date && (!endsOn || o.date <= endsOn) && weekdays.includes(weekday(o.date)) && overlaps(startMin, duration, o.startMin, o.durationMin));
    }
    return active.filter((o) => o.date === date && overlaps(startMin, duration, o.startMin, o.durationMin));
  }, [timed, startMin, occurrences, mode, date, endsOn, weekdays, duration]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) { setError("Escribe un título."); titleRef.current?.focus(); return; }
    if (timed && startMin == null) { setError("Hora no válida."); return; }
    const common = { title, categoryId, subjectId: subjectId || null };
    setSaving(true);
    const r = await run(() => {
      if (mode === "recurrente") {
        return createSeriesAction({ ...common, weekdays, startMin: startMin!, durationMin: duration, startsOn: date, endsOn: endsOn || null, locked });
      }
      if (mode === "planificable") {
        return createActivityAction({ ...common, kind: "planificable", durationMin: duration, priority, dueDate: dueDate || null, date: place ? date : null, startMin: place ? startMin : null });
      }
      if (allDay) return createActivityAction({ ...common, kind: "puntual", allDay: true, date, endDate: endDate || null });
      return createActivityAction({ ...common, kind: "puntual", date, startMin: startMin!, durationMin: duration });
    });
    setSaving(false);
    if (r?.ok) onClose();
    else if (r) setError(r.error);
  };

  const label = "flex flex-col gap-1 text-[13px] font-medium text-[#3b3e47]";
  return (
    <>
      <button aria-label="Cerrar" tabIndex={-1} onClick={onClose} className="fixed inset-0 z-[60] bg-black/30" />
      <div role="dialog" aria-modal="true" aria-labelledby="nueva-actividad"
        className="fixed inset-x-0 bottom-0 z-[61] flex max-h-[92dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-auto md:top-1/2 md:left-1/2 md:w-[520px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <h2 id="nueva-actividad" className="flex-1 text-[16px] font-semibold">Nueva actividad</h2>
            <button type="button" className="btn border-transparent px-2" onClick={onClose} aria-label="Cerrar sin guardar"><X size={18} /></button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <input ref={titleRef} className="input h-11 text-[15px]" placeholder="¿Qué vas a hacer?" aria-label="Título" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />

            <div className="flex flex-col gap-1.5">
              <div className="inline-flex rounded-[10px] bg-[#efeff3] p-[3px]" role="radiogroup" aria-label="Tipo">
                {MODES.map((m) => (
                  <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => changeMode(m.id)}
                    className={clsx("h-8 flex-1 rounded-lg px-3 text-[13px] font-medium", mode === m.id ? "bg-white shadow-sm" : "text-[#5b5f6b]")}>{m.label}</button>
                ))}
              </div>
              <p className="text-xs text-muted">{MODES.find((m) => m.id === mode)!.hint}</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-[#3b3e47]" id="cat-label">Categoría</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="cat-label">
                {selectable.map((c) => (
                  <button key={c.id} type="button" role="radio" aria-checked={categoryId === c.id} onClick={() => { setCategoryId(c.id); setCatTouched(true); }}
                    className={clsx("flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px]", categoryId === c.id ? "border-transparent font-semibold" : "border-line bg-white")}
                    style={categoryId === c.id ? { background: c.color, color: "#fff" } : undefined}>
                    <span className="size-2.5 rounded-full" style={{ background: categoryId === c.id ? "#fff" : c.color }} aria-hidden />{c.name}
                  </button>
                ))}
              </div>
            </div>

            {subjects.length > 0 && (
              <label className={label}>Asignatura (opcional)
                <select className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                  <option value="">Ninguna</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}

            {mode === "puntual" && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-indigo-600" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />Todo el día (viajes, días especiales)</label>
            )}

            {mode === "recurrente" && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium text-[#3b3e47]" id="dias-label">Se repite los</span>
                <div className="flex gap-1.5" role="group" aria-labelledby="dias-label">
                  {DOW_SHORT.map((d, i) => (
                    <button key={d} type="button" aria-pressed={weekdays.includes(i)} aria-label={d}
                      onClick={() => setWeekdays((w) => (w.includes(i) ? (w.length > 1 ? w.filter((x) => x !== i) : w) : [...w, i].sort()))}
                      className={clsx("flex h-9 flex-1 items-center justify-center rounded-lg border text-[13px] font-semibold", weekdays.includes(i) ? "border-brand bg-brand text-white" : "border-line bg-white text-[#3b3e47]")}>{d.slice(0, 1)}</button>
                  ))}
                </div>
              </div>
            )}

            {mode === "planificable" && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-indigo-600" checked={place} onChange={(e) => setPlace(e.target.checked)} />Colocarla ya en un día y hora (si no, va a «Por planificar»)</label>
            )}

            <div className="grid grid-cols-2 gap-3">
              {(mode !== "planificable" || place) && (
                <label className={label}>{mode === "recurrente" ? "Desde" : allDay ? "Desde" : "Día"}
                  <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
                </label>
              )}
              {mode === "puntual" && allDay && (
                <label className={label}>Hasta (opcional)
                  <input type="date" className="input" value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} />
                </label>
              )}
              {mode === "recurrente" && (
                <label className={label}>Hasta (opcional)
                  <input type="date" className="input" value={endsOn} min={date} onChange={(e) => setEndsOn(e.target.value)} />
                </label>
              )}
              {timed && (
                <label className={label}>Hora
                  <input type="time" step={900} className="input" value={start} onChange={(e) => setStart(e.target.value)} required />
                </label>
              )}
              {!(mode === "puntual" && allDay) && (
                <label className={label}>Duración
                  <select className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                    {DURATIONS.map((m) => <option key={m} value={m}>{durationLabel(m)}</option>)}
                  </select>
                </label>
              )}
              {mode === "planificable" && (
                <>
                  <label className={label}>Prioridad
                    <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
                      <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
                    </select>
                  </label>
                  <label className={label}>Hacerla como tarde el (opcional)
                    <input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </label>
                </>
              )}
            </div>

            {mode === "recurrente" && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-indigo-600" checked={locked} onChange={(e) => setLocked(e.target.checked)} />Horario fijo (por ejemplo, una clase): no se puede arrastrar por error</label>
            )}

            {clashes.length > 0 && (
              <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900" role="status">
                <AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden />
                <div>Se solapa con {clashes.slice(0, 3).map((o) => `«${o.title}» (${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)})`).join(", ")}{clashes.length > 3 ? ` y ${clashes.length - 3} más` : ""}. Puedes guardarla igualmente: quedará marcada como conflicto y no se moverá nada.</div>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" disabled={!ready || saving}>{saving ? "Guardando…" : clashes.length ? "Guardar igualmente" : "Guardar"}</button>
          </div>
        </form>
      </div>
    </>
  );
}
