"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, CalendarPlus, Pencil, Play, Plus, X } from "lucide-react";
import { DOW_SHORT, formatMinutes } from "@/lib/dates";
import { fmt, MUSCLE_GROUPS, num } from "@/lib/training";
import {
  createExerciseAction, createRoutineAction, deleteExerciseAction, deleteRoutineAction, scheduleTrainingAction, updateRoutineAction,
} from "@/app/training-actions";
import { ConfirmButton, fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { card, h2, NoSports, type Common, type Exercise, type RoutineRow, type Run } from "./TrainingApp";

export function Routines(p: Common) {
  const { sports, routines, exercises, run, busy, today } = p;
  const gyms = sports.filter((s) => s.kind === "gimnasio");
  const [creating, setCreating] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  if (!sports.length) return <NoSports />;
  return (
    <div className="flex flex-col gap-4">
      {!gyms.length && (
        <div className={card}>
          <p className="text-sm">Las rutinas con ejercicios, series y pesos son para un deporte de tipo <strong>gimnasio</strong>. Añade uno en «Deportes» (p. ej. «Gimnasio»).</p>
          <Link className="btn self-start" href="/entrenamientos?tab=deportes">Ir a deportes</Link>
        </div>
      )}
      {gyms.map((g) => (
        <section key={g.id} className={card} aria-label={`Rutinas de ${g.name}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={h2}>Rutinas de {g.name}</h2>
            <span className="flex-1" />
            <Link className="btn" href="/entrenamientos?tab=ia">Pedir rutinas a la IA</Link>
            <button className="btn btn-primary" onClick={() => { setCreating(g.id); setEditing(null); }}><Plus size={15} aria-hidden />Nueva rutina</button>
          </div>
          {creating === g.id && <RoutineEditor sportId={g.id} exercises={exercises} run={run} busy={busy} onDone={() => setCreating(null)} />}
          {routines.filter((r) => r.sportId === g.id).map((r) => editing === r.id
            ? <RoutineEditor key={r.id} sportId={g.id} routine={r} exercises={exercises} run={run} busy={busy} onDone={() => setEditing(null)} />
            : <RoutineCard key={r.id} r={r} run={run} busy={busy} today={today} defaultMin={g.minutesPerSession ?? 60} onEdit={() => { setEditing(r.id); setCreating(null); }} />)}
          {!routines.some((r) => r.sportId === g.id) && creating !== g.id && <p className="text-sm text-muted">Todavía no hay rutinas. Crea una (p. ej. «Torso» y «Pierna») o pídesela a la IA.</p>}
        </section>
      ))}
      <ExerciseLibrary exercises={exercises} run={run} busy={busy} />
    </div>
  );
}

function RoutineCard({ r, run, busy, today, defaultMin, onEdit }: { r: RoutineRow; run: Run; busy: boolean; today: string; defaultMin: number; onEdit: () => void }) {
  const [scheduling, setScheduling] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3" data-testid="routine">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{r.name}</h3>
        <span className="text-xs text-muted">{r.items.length} ejercicios</span>
        <span className="flex-1" />
        <Link className="btn h-8 btn-primary" href={`/entrenamientos?tab=registrar&routine=${r.id}`}><Play size={14} aria-hidden />Empezar</Link>
        <button className="btn h-8" onClick={onEdit}><Pencil size={14} aria-hidden />Editar</button>
        <button className="btn h-8" onClick={() => setScheduling(!scheduling)}><CalendarPlus size={14} aria-hidden />Horario</button>
      </div>
      {r.notes && <p className="text-sm text-muted">{r.notes}</p>}
      {r.schedule.length > 0 && <p className="text-xs text-emerald-800">En el calendario: {r.schedule.map((s) => `${s.weekdays.map((d) => DOW_SHORT[d].toLowerCase()).join(", ")} a las ${formatMinutes(s.startMin)}`).join(" · ")}</p>}
      <ol className="flex flex-col gap-1 text-sm">
        {r.items.map((i) => (
          <li key={i.id} className="flex flex-wrap gap-x-2">
            <span className="font-medium">{i.exercise}</span>
            <span className="text-muted">{i.sets} × {i.repsMin === i.repsMax ? i.repsMin : `${i.repsMin}-${i.repsMax}`}{i.weightKg != null ? ` · ${fmt(i.weightKg, 2)} kg` : ""} · descanso {i.restSec} s</span>
            {i.notes && <span className="text-xs text-muted">({i.notes})</span>}
          </li>
        ))}
      </ol>
      {scheduling && <ScheduleForm sportId={r.sportId} routineId={r.id} run={run} busy={busy} today={today} defaultMin={defaultMin} onDone={() => setScheduling(false)} />}
    </div>
  );
}

type Item = { exerciseId: string; sets: string; repsMin: string; repsMax: string; weightKg: string; restSec: string; notes: string };

function RoutineEditor({ sportId, routine, exercises, run, busy, onDone }: { sportId: string; routine?: RoutineRow; exercises: Exercise[]; run: Run; busy: boolean; onDone: () => void }) {
  const ready = useHydrated();
  const [name, setName] = useState(routine?.name ?? "");
  const [notes, setNotes] = useState(routine?.notes ?? "");
  const [items, setItems] = useState<Item[]>(routine?.items.map((i) => ({
    exerciseId: i.exerciseId, sets: String(i.sets), repsMin: String(i.repsMin), repsMax: String(i.repsMax),
    weightKg: i.weightKg == null ? "" : String(i.weightKg).replace(".", ","), restSec: String(i.restSec), notes: i.notes ?? "",
  })) ?? []);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const exName = (id: string) => exercises.find((e) => e.id === id)?.name ?? "Ejercicio";
  const set = (n: number, k: keyof Item, v: string) => setItems((xs) => xs.map((x, i) => (i === n ? { ...x, [k]: v } : x)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = items.map((i) => ({
      exerciseId: i.exerciseId, sets: Math.round(num(i.sets) ?? 0), repsMin: Math.round(num(i.repsMin) ?? 0), repsMax: Math.round(num(i.repsMax) ?? 0),
      weightKg: i.weightKg.trim() ? num(i.weightKg) : null, restSec: Math.round(num(i.restSec) ?? 90), notes: i.notes.trim() || null,
    }));
    const r = await run(() => (routine ? updateRoutineAction(routine.id, { name, notes: notes || null, items: parsed }) : createRoutineAction({ sportId, name, notes: notes || null, items: parsed })));
    if (r?.ok) onDone();
    else if (r && !r.ok) setError(r.error);
  };

  return (
    <form className="flex flex-col gap-3 rounded-xl bg-[#f8f8fb] p-3 ring-1 ring-line" onSubmit={save} aria-label={routine ? `Editar ${routine.name}` : "Nueva rutina"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldLabel}>Nombre de la rutina<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="p. ej. Torso A" /></label>
        <label className={fieldLabel}>Notas (opcional)<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></label>
      </div>
      {items.map((i, n) => (
        <div key={n} className="flex flex-col gap-2 rounded-lg bg-white p-2.5 ring-1 ring-line" role="group" aria-label={exName(i.exerciseId)}>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-medium">{n + 1}. {exName(i.exerciseId)}</span>
            <button type="button" className="btn h-7 px-1.5" aria-label="Subir" disabled={!n} onClick={() => setItems((xs) => { const c = [...xs]; [c[n - 1], c[n]] = [c[n], c[n - 1]]; return c; })}><ArrowUp size={13} /></button>
            <button type="button" className="btn h-7 px-1.5" aria-label="Bajar" disabled={n === items.length - 1} onClick={() => setItems((xs) => { const c = [...xs]; [c[n + 1], c[n]] = [c[n], c[n + 1]]; return c; })}><ArrowDown size={13} /></button>
            <button type="button" className="btn h-7 px-1.5" aria-label={`Quitar ${exName(i.exerciseId)}`} onClick={() => setItems((xs) => xs.filter((_, j) => j !== n))}><X size={13} /></button>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <label className={fieldLabel}>Series<input className="input h-9" inputMode="numeric" value={i.sets} onChange={(e) => set(n, "sets", e.target.value)} /></label>
            <label className={fieldLabel}>Reps mín.<input className="input h-9" inputMode="numeric" value={i.repsMin} onChange={(e) => set(n, "repsMin", e.target.value)} /></label>
            <label className={fieldLabel}>Reps máx.<input className="input h-9" inputMode="numeric" value={i.repsMax} onChange={(e) => set(n, "repsMax", e.target.value)} /></label>
            <label className={fieldLabel}>Peso (kg)<input className="input h-9" inputMode="decimal" value={i.weightKg} placeholder="—" onChange={(e) => set(n, "weightKg", e.target.value)} /></label>
            <label className={fieldLabel}>Descanso (s)<input className="input h-9" inputMode="numeric" value={i.restSec} onChange={(e) => set(n, "restSec", e.target.value)} /></label>
            <label className={fieldLabel}>Nota<input className="input h-9" value={i.notes} onChange={(e) => set(n, "notes", e.target.value)} maxLength={300} /></label>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <select className="input min-w-0 flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Ejercicio para la rutina">
          <option value="">Elige un ejercicio…</option>
          {MUSCLE_GROUPS.map((g) => {
            const list = exercises.filter((x) => x.muscleGroup === g);
            return list.length ? <optgroup key={g} label={g}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup> : null;
          })}
        </select>
        <button type="button" className="btn" disabled={!pick} onClick={() => { setItems((xs) => [...xs, { exerciseId: pick, sets: "3", repsMin: "8", repsMax: "12", weightKg: "", restSec: "90", notes: "" }]); setPick(""); }}>
          <Plus size={15} aria-hidden />Añadir a la rutina
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy || !ready}>{routine ? "Guardar rutina" : "Crear rutina"}</button>
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        <span className="flex-1" />
        {routine && <ConfirmButton disabled={busy} confirm={`¿Eliminar la rutina «${routine.name}»? Tus entrenamientos ya registrados se conservan.`} onConfirm={async () => { const r = await run(() => deleteRoutineAction(routine.id)); if (r?.ok) onDone(); }}>Eliminar rutina</ConfirmButton>}
      </div>
    </form>
  );
}

/** Pone un entrenamiento fijo en el calendario, que se repite cada semana. */
export function ScheduleForm({ sportId, routineId, run, busy, today, defaultMin, onDone }: { sportId: string; routineId: string | null; run: Run; busy: boolean; today: string; defaultMin: number; onDone: () => void }) {
  const ready = useHydrated();
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState("18:00");
  const [dur, setDur] = useState(String(defaultMin));
  const [from, setFrom] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const m = /^(\d{1,2}):(\d{2})$/.exec(time);
    if (!m) { setError("Hora no válida."); return; }
    const r = await run(() => scheduleTrainingAction({ sportId, routineId, weekdays: days, startMin: +m[1] * 60 + +m[2], durationMin: Math.round(num(dur) ?? 0), startsOn: from, endsOn: null }));
    if (r?.ok) onDone();
    else if (r && !r.ok) setError(r.error);
  };
  return (
    <form className="flex flex-col gap-2 rounded-lg bg-[#f8f8fb] p-3 ring-1 ring-line" onSubmit={save} aria-label="Horario en el calendario">
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="mb-1 text-[12.5px] font-medium">Días de la semana</legend>
        {DOW_SHORT.map((d, i) => (
          <button key={d} type="button" aria-pressed={days.includes(i)} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}
            className={`btn h-8 px-2.5 ${days.includes(i) ? "btn-primary" : ""}`}>{d}</button>
        ))}
      </fieldset>
      <div className="grid grid-cols-3 gap-2">
        <label className={fieldLabel}>Hora<input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className={fieldLabel}>Duración (min)<input className="input" inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} /></label>
        <label className={fieldLabel}>Desde<input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || !ready}>Añadir al calendario</button>
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
      </div>
    </form>
  );
}

function ExerciseLibrary({ exercises, run, busy }: { exercises: Exercise[]; run: Run; busy: boolean }) {
  const ready = useHydrated();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", muscleGroup: "Pecho", equipment: "" });
  const [error, setError] = useState<string | null>(null);
  return (
    <section className={card} aria-labelledby="h-biblioteca">
      <div className="flex items-center gap-2">
        <h2 id="h-biblioteca" className={h2}>Biblioteca de ejercicios</h2>
        <span className="text-xs text-muted">{exercises.length}</span>
        <span className="flex-1" />
        <button className="btn" onClick={() => setOpen(!open)}>{open ? "Ocultar" : "Ver y añadir"}</button>
      </div>
      {open && (
        <>
          <form className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" aria-label="Nuevo ejercicio" onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            const r = await run(() => createExerciseAction({ name: f.name, muscleGroup: f.muscleGroup as (typeof MUSCLE_GROUPS)[number], equipment: f.equipment || null }));
            if (r?.ok) setF({ ...f, name: "", equipment: "" });
            else if (r && !r.ok) setError(r.error);
          }}>
            <input className="input" placeholder="Nombre del ejercicio" aria-label="Nombre del ejercicio" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} />
            <select className="input" aria-label="Grupo muscular" value={f.muscleGroup} onChange={(e) => setF({ ...f, muscleGroup: e.target.value })}>{MUSCLE_GROUPS.map((g) => <option key={g}>{g}</option>)}</select>
            <input className="input" placeholder="Material (opcional)" aria-label="Material" value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} maxLength={60} />
            <button className="btn btn-primary" disabled={busy || !ready || !f.name.trim()}><Plus size={15} aria-hidden />Añadir</button>
          </form>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MUSCLE_GROUPS.map((g) => {
              const list = exercises.filter((x) => x.muscleGroup === g);
              if (!list.length) return null;
              return (
                <div key={g}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{g}</p>
                  <ul className="flex flex-col gap-1">
                    {list.map((x) => (
                      <li key={x.id} className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">{x.name}{x.equipment ? <span className="text-xs text-muted"> · {x.equipment}</span> : null}</span>
                        <ConfirmButton small disabled={busy} confirm={`¿Eliminar «${x.name}»? Se borran también sus series registradas.`} onConfirm={() => run(() => deleteExerciseAction(x.id))}>Quitar</ConfirmButton>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
