"use client";

import { useState } from "react";
import { savePlanning, savePreferences, setCategoryColor, setSubjectColor } from "@/app/actions";
import { checkAiAction, setAiModelAction } from "@/app/ai-settings-actions";
import { formatMinutes } from "@/lib/dates";
import { useHydrated } from "./useHydrated";
import { useSettle } from "./useSettle";

export function PreferencesForm({ prefs }: { prefs: { dayStartMin: number; dayEndMin: number; slotMinutes: number } }) {
  const [v, setV] = useState(prefs);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const ready = useHydrated();
  const settle = useSettle();
  const update = async (patch: Partial<typeof v>) => {
    const prev = v, next = { ...v, ...patch };
    setV(next);
    setPending(true);
    try {
      const r = await savePreferences({ ...next, slotMinutes: next.slotMinutes as 15 | 30 | 60 });
      if (r.ok) { setMsg({ ok: true, text: r.message ?? "Guardado." }); settle(); }
      else { setV(prev); setMsg({ ok: false, text: r.error }); }
    } catch { setV(prev); setMsg({ ok: false, text: "No se ha podido guardar. Inténtalo de nuevo." }); }
    finally { setPending(false); }
  };
  const sel = "input w-auto h-9 text-[13px] disabled:opacity-60";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">Empieza a las
          <select disabled={!ready} className={sel} value={v.dayStartMin} onChange={(e) => update({ dayStartMin: Number(e.target.value) })}>
            {[5, 6, 7, 8, 9].map((h) => <option key={h} value={h * 60}>{formatMinutes(h * 60)}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">Termina a las
          <select disabled={!ready} className={sel} value={v.dayEndMin} onChange={(e) => update({ dayEndMin: Number(e.target.value) })}>
            {[22, 23, 24, 25, 26].map((h) => <option key={h} value={h * 60}>{formatMinutes(h * 60)}{h > 24 ? " (día siguiente)" : ""}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">Intervalo
          <select disabled={!ready} className={sel} value={v.slotMinutes} onChange={(e) => update({ slotMinutes: Number(e.target.value) as 15 | 30 | 60 })}>
            {[15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
      </div>
      <p role="status" className={`min-h-4 text-xs ${msg?.ok === false ? "text-red-700" : "text-emerald-700"}`}>{pending ? "Guardando…" : msg?.text}</p>
    </div>
  );
}

export function ColorList({ items, kind }: { items: { id: string; name: string; color: string }[]; kind: "category" | "subject" }) {
  const [error, setError] = useState<string | null>(null);
  const ready = useHydrated();
  const settle = useSettle();
  if (!items.length) return <p className="text-sm text-muted">Todavía no hay asignaturas. Se crean en Estudios o con los datos de demostración.</p>;
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2.5">
        {items.map((it) => (
          <label key={it.id} className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-line px-2.5 py-2 text-[13.5px]">
            <input type="color" disabled={!ready} defaultValue={it.color} aria-label={`Color de ${it.name}`} className="size-[30px] cursor-pointer border-0 bg-transparent p-0"
              onChange={async (e) => { const c = e.target.value; try { const r = kind === "category" ? await setCategoryColor(it.id, c) : await setSubjectColor(it.id, c); setError(r.ok ? null : r.error); if (r.ok) settle(); } catch { setError("No se ha podido guardar el color."); } }} />
            {it.name}
          </label>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </>
  );
}

type Win = { weekday: number; startMin: number; endMin: number };
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/** Disponibilidad para el planificador: franjas por día, descanso entre actividades y máximo diario. */
export function PlanningForm({ windows, breakMin, maxPlannedMinPerDay, dayStartMin, dayEndMin }: {
  windows: Win[]; breakMin: number; maxPlannedMinPerDay: number; dayStartMin: number; dayEndMin: number;
}) {
  const [ws, setWs] = useState<Win[]>(windows);
  const [brk, setBrk] = useState(breakMin);
  const [max, setMax] = useState(maxPlannedMinPerDay);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const ready = useHydrated();
  const settle = useSettle();
  const toMin = (v: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v);
    if (!m) return null;
    const x = Number(m[1]) * 60 + Number(m[2]);
    return x < dayStartMin && dayEndMin > 1440 ? x + 1440 : x;
  };
  const update = (i: number, patch: Partial<Win>) => setWs((s) => s.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  const save = async () => {
    setPending(true);
    try {
      const r = await savePlanning({ windows: ws, breakMin: brk, maxPlannedMinPerDay: max });
      setMsg(r.ok ? { ok: true, text: r.message ?? "Guardado." } : { ok: false, text: r.error });
      if (r.ok) settle();
    } catch { setMsg({ ok: false, text: "No se ha podido guardar. Inténtalo de nuevo." }); }
    finally { setPending(false); }
  };
  const sel = "input w-auto h-9 text-[13px]";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-muted">El planificador solo coloca actividades dentro de estas franjas, sin pisar tu horario fijo ni lo que ya tengas.</p>
      <div className="flex flex-col divide-y divide-line">
        {DAYS.map((name, d) => (
          <div key={d} className="flex flex-wrap items-center gap-2 py-2">
            <span className="w-24 text-sm font-medium">{name}</span>
            {ws.map((w, i) => w.weekday !== d ? null : (
              <span key={i} className="flex items-center gap-1 rounded-xl bg-[#f4f4f7] py-1 pr-1 pl-2 text-[13px]">
                <input type="time" step={900} className="input h-8 w-[104px] px-2 text-[13px]" aria-label={`${name}: desde`} value={formatMinutes(w.startMin)}
                  onChange={(e) => { const m = toMin(e.target.value); if (m != null) update(i, { startMin: m }); }} />
                –
                <input type="time" step={900} className="input h-8 w-[104px] px-2 text-[13px]" aria-label={`${name}: hasta`} value={formatMinutes(w.endMin)}
                  onChange={(e) => { const m = toMin(e.target.value); if (m != null) update(i, { endMin: m }); }} />
                <button type="button" className="flex size-7 items-center justify-center rounded-lg text-[#8a8d97] hover:bg-white" aria-label={`Quitar franja del ${name.toLowerCase()}`}
                  onClick={() => setWs((s) => s.filter((_, j) => j !== i))}>×</button>
              </span>
            ))}
            {!ws.some((w) => w.weekday === d) && <span className="text-[13px] text-muted">No disponible</span>}
            <button type="button" className="btn h-8 text-xs" onClick={() => setWs((s) => [...s, { weekday: d, startMin: 17 * 60, endMin: 19 * 60 }])} aria-label={`Añadir franja el ${name.toLowerCase()}`}>+ Franja</button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">Descanso entre actividades
          <select className={sel} value={brk} onChange={(e) => setBrk(Number(e.target.value))}>
            {[0, 5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m ? `${m} min` : "Sin descanso"}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">Máximo planificado al día
          <select className={sel} value={max} onChange={(e) => setMax(Number(e.target.value))}>
            {[60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480].map((m) => <option key={m} value={m}>{m % 60 ? `${Math.floor(m / 60)} h 30 min` : `${m / 60} h`}</option>)}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={!ready || pending} onClick={save}>{pending ? "Guardando…" : "Guardar planificación"}</button>
        <p role="status" className={msg?.ok ? "text-xs text-emerald-700" : "text-xs text-red-700"}>{msg?.text}</p>
      </div>
    </div>
  );
}

/** Modelo de IA y comprobación de que la IA responde. */
export function AiSettings({ model, models, setup }: { model: string; models: { id: string; label: string }[]; setup: string }) {
  const ready = useHydrated();
  const [value, setValue] = useState(model);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"modelo" | "prueba" | null>(null);
  const change = async (m: string) => {
    const prev = value;
    setValue(m);
    setBusy("modelo");
    try {
      const r = await setAiModelAction(m);
      if (r.ok) setMsg({ ok: true, text: r.message });
      else { setValue(prev); setMsg({ ok: false, text: r.error }); }
    } catch { setValue(prev); setMsg({ ok: false, text: "No se ha podido guardar. Inténtalo de nuevo." }); } finally { setBusy(null); }
  };
  const check = async () => {
    setBusy("prueba");
    setMsg(null);
    try {
      const r = await checkAiAction();
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
    } catch { setMsg({ ok: false, text: "No se ha podido comprobar. Revisa la conexión." }); } finally { setBusy(null); }
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{setup}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">Modelo de IA
          <select className="input h-9 w-auto text-[13px]" disabled={!ready || busy != null} value={value} onChange={(e) => change(e.target.value)}>
            {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <button type="button" className="btn h-9" disabled={!ready || busy != null} onClick={check}>{busy === "prueba" ? "Comprobando…" : "Comprobar la IA"}</button>
      </div>
      <p role="status" className={`min-h-4 text-sm ${msg?.ok === false ? "text-red-700" : "text-emerald-700"}`}>{busy === "modelo" ? "Guardando…" : msg?.text}</p>
    </div>
  );
}
