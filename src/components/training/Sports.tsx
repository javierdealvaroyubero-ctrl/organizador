"use client";

import { useState } from "react";
import { CalendarPlus, Pencil, Plus, X } from "lucide-react";
import { LEVELS, levelLabel, metricKey, sportPreset, type SportMetric } from "@/lib/training";
import { createSportAction, deleteSportAction, updateSportAction } from "@/app/training-actions";
import { ConfirmButton, fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { ScheduleForm } from "./Routines";
import { card, h2, type Common, type Run, type Sport } from "./TrainingApp";

const COLORS = ["#10B981", "#0EA5E9", "#F97316", "#8B5CF6", "#EF4444", "#EAB308", "#14B8A6", "#EC4899"];

export function Sports({ sports, run, busy, today }: Common) {
  const [creating, setCreating] = useState(!sports.length);
  const [editing, setEditing] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted">Tu perfil en cada deporte: lo usan el historial, el progreso y la IA para planificar teniendo en cuenta todos a la vez.</p>
        <button className="btn btn-primary" onClick={() => { setCreating(true); setEditing(null); }}><Plus size={15} aria-hidden />Añadir deporte</button>
      </div>
      {creating && <SportForm run={run} busy={busy} usedColors={sports.map((s) => s.color)} onDone={() => setCreating(false)} />}
      <div className="grid gap-4 md:grid-cols-2">
        {sports.map((s) => editing === s.id
          ? <SportForm key={s.id} sport={s} run={run} busy={busy} usedColors={[]} onDone={() => setEditing(null)} />
          : (
            <article key={s.id} className={card} aria-label={s.name} data-testid="sport-card">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: s.color }} aria-hidden />
                <h2 className={h2}>{s.name}</h2>
                <span className="rounded-full bg-[#f1f1f6] px-2 py-0.5 text-xs">{s.kind === "gimnasio" ? "Gimnasio" : "Deporte"} · {levelLabel(s.level)}</span>
                <span className="flex-1" />
                <button className="btn h-8" onClick={() => setScheduling(scheduling === s.id ? null : s.id)}><CalendarPlus size={14} aria-hidden />Horario</button>
                <button className="btn h-8" onClick={() => { setEditing(s.id); setCreating(false); }}><Pencil size={14} aria-hidden />Editar</button>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {s.daysPerWeek != null && <><dt className="text-muted">Días</dt><dd>{s.daysPerWeek} por semana{s.minutesPerSession ? ` · ${s.minutesPerSession} min` : ""}</dd></>}
                {s.goal && <><dt className="text-muted">Objetivo</dt><dd>{s.goal}</dd></>}
                {s.experience && <><dt className="text-muted">Experiencia</dt><dd>{s.experience}</dd></>}
                {s.preferences && <><dt className="text-muted">Preferencias</dt><dd>{s.preferences}</dd></>}
                {s.limitations && <><dt className="text-muted">Limitaciones</dt><dd>{s.limitations}</dd></>}
                {s.metrics.length > 0 && <><dt className="text-muted">Métricas</dt><dd>{s.metrics.map((m) => `${m.label}${m.unit ? ` (${m.unit})` : ""}`).join(", ")}</dd></>}
              </dl>
              {scheduling === s.id && (
                <>
                  {s.kind === "gimnasio" && <p className="text-xs text-muted">Para el gimnasio puedes poner el horario de cada rutina en «Rutinas».</p>}
                  <ScheduleForm sportId={s.id} routineId={null} run={run} busy={busy} today={today} defaultMin={s.minutesPerSession ?? 60} onDone={() => setScheduling(null)} />
                </>
              )}
            </article>
          ))}
      </div>
    </div>
  );
}

function SportForm({ sport, run, busy, usedColors, onDone }: { sport?: Sport; run: Run; busy: boolean; usedColors: string[]; onDone: () => void }) {
  const ready = useHydrated();
  const [f, setF] = useState({
    name: sport?.name ?? "", kind: sport?.kind ?? "otro", level: sport?.level ?? "principiante",
    daysPerWeek: sport?.daysPerWeek != null ? String(sport.daysPerWeek) : "", minutesPerSession: sport?.minutesPerSession != null ? String(sport.minutesPerSession) : "",
    goal: sport?.goal ?? "", experience: sport?.experience ?? "", preferences: sport?.preferences ?? "", limitations: sport?.limitations ?? "",
    color: sport?.color ?? COLORS.find((c) => !usedColors.includes(c)) ?? COLORS[0],
  });
  const [metrics, setMetrics] = useState<SportMetric[]>(sport?.metrics ?? []);
  const [touched, setTouched] = useState(!!sport);
  const [newMetric, setNewMetric] = useState({ label: "", unit: "" });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));

  const onName = (name: string) => {
    set("name", name);
    if (touched) return;
    const p = sportPreset(name);
    setF((s) => ({ ...s, name, kind: p.kind }));
    setMetrics(p.metrics);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const intOrNull = (v: string) => (v.trim() ? Math.round(Number(v.replace(",", "."))) : null);
    const input = {
      name: f.name, kind: f.kind as "gimnasio" | "otro", level: f.level as "principiante", color: f.color,
      daysPerWeek: intOrNull(f.daysPerWeek), minutesPerSession: intOrNull(f.minutesPerSession),
      goal: f.goal || null, experience: f.experience || null, preferences: f.preferences || null, limitations: f.limitations || null, metrics,
    };
    const r = await run(() => (sport ? updateSportAction(sport.id, input) : createSportAction(input)));
    if (r?.ok) onDone();
    else if (r && !r.ok) setError(r.error);
  };

  return (
    <form className={`${card} ring-2 ring-indigo-100`} onSubmit={save} aria-label={sport ? `Editar ${sport.name}` : "Nuevo deporte"}>
      <h2 className={h2}>{sport ? `Editar ${sport.name}` : "Nuevo deporte"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldLabel}>Deporte<input className="input" value={f.name} onChange={(e) => onName(e.target.value)} maxLength={80} placeholder="p. ej. Gimnasio, Correr, Fútbol" /></label>
        <label className={fieldLabel}>Tipo
          <select className="input" value={f.kind} onChange={(e) => { setTouched(true); set("kind", e.target.value); }}>
            <option value="gimnasio">Gimnasio (rutinas, series, repeticiones y pesos)</option>
            <option value="otro">Otro deporte (tiempo y métricas propias)</option>
          </select>
        </label>
        <label className={fieldLabel}>Nivel
          <select className="input" value={f.level} onChange={(e) => set("level", e.target.value)}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={fieldLabel}>Días por semana<input className="input" inputMode="numeric" value={f.daysPerWeek} onChange={(e) => set("daysPerWeek", e.target.value)} /></label>
          <label className={fieldLabel}>Minutos por sesión<input className="input" inputMode="numeric" value={f.minutesPerSession} onChange={(e) => set("minutesPerSession", e.target.value)} /></label>
        </div>
        <label className={fieldLabel}>Objetivos<textarea className="input min-h-14 py-2" value={f.goal} onChange={(e) => set("goal", e.target.value)} maxLength={500} placeholder="p. ej. ganar fuerza, correr 10 km, entrar en el equipo…" /></label>
        <label className={fieldLabel}>Experiencia<textarea className="input min-h-14 py-2" value={f.experience} onChange={(e) => set("experience", e.target.value)} maxLength={500} placeholder="p. ej. dos años jugando en el club" /></label>
        <label className={fieldLabel}>Preferencias<textarea className="input min-h-14 py-2" value={f.preferences} onChange={(e) => set("preferences", e.target.value)} maxLength={500} placeholder="p. ej. prefiero entrenar por la tarde, odio la cinta…" /></label>
        <label className={fieldLabel}>Limitaciones o lesiones<textarea className="input min-h-14 py-2" value={f.limitations} onChange={(e) => set("limitations", e.target.value)} maxLength={500} placeholder="p. ej. molestias en la rodilla derecha" /></label>
      </div>
      {f.kind !== "gimnasio" && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-[12.5px] font-medium">Métricas de este deporte</legend>
          <div className="flex flex-wrap gap-1.5">
            {metrics.map((m) => (
              <span key={m.key} className="flex items-center gap-1 rounded-full bg-[#f1f1f6] py-1 pl-2.5 pr-1 text-xs">
                {m.label}{m.unit ? ` (${m.unit})` : ""}
                <button type="button" aria-label={`Quitar ${m.label}`} className="rounded-full p-0.5 hover:bg-white" onClick={() => { setTouched(true); setMetrics(metrics.filter((x) => x.key !== m.key)); }}><X size={12} /></button>
              </span>
            ))}
            {!metrics.length && <span className="text-xs text-muted">Sin métricas: solo se apunta el tiempo y el esfuerzo.</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <input className="input h-9 min-w-0 flex-1" placeholder="Nueva métrica (p. ej. Distancia)" aria-label="Nombre de la métrica" value={newMetric.label} onChange={(e) => setNewMetric({ ...newMetric, label: e.target.value })} maxLength={40} />
            <input className="input h-9 w-28" placeholder="Unidad (km)" aria-label="Unidad" value={newMetric.unit} onChange={(e) => setNewMetric({ ...newMetric, unit: e.target.value })} maxLength={15} />
            <button type="button" className="btn h-9" disabled={!newMetric.label.trim() || metrics.length >= 10} onClick={() => {
              const key = metricKey(newMetric.label);
              if (metrics.some((m) => m.key === key)) { setError("Ya hay una métrica con ese nombre."); return; }
              setTouched(true);
              setMetrics([...metrics, { key, label: newMetric.label.trim(), unit: newMetric.unit.trim() }]);
              setNewMetric({ label: "", unit: "" });
            }}><Plus size={14} aria-hidden />Añadir métrica</button>
          </div>
        </fieldset>
      )}
      <fieldset className="flex flex-wrap items-center gap-1.5">
        <legend className="mb-1 text-[12.5px] font-medium">Color</legend>
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={f.color === c} onClick={() => set("color", c)}
            className={`h-7 w-7 rounded-full ring-offset-2 ${f.color === c ? "ring-2 ring-[#1f2029]" : ""}`} style={{ background: c }} />
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy || !ready || !f.name.trim()}>{sport ? "Guardar" : "Añadir deporte"}</button>
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        <span className="flex-1" />
        {sport && <ConfirmButton disabled={busy} confirm={`¿Eliminar «${sport.name}» con sus rutinas y TODO su historial de entrenamientos? No se puede deshacer. Sus actividades del calendario se conservan.`}
          onConfirm={async () => { const r = await run(() => deleteSportAction(sport.id)); if (r?.ok) onDone(); }}>Eliminar deporte</ConfirmButton>}
      </div>
    </form>
  );
}
