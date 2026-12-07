"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Plus, Timer, Trash2, X } from "lucide-react";
import { DOW_SHORT, formatMinutes, longDate, weekday } from "@/lib/dates";
import { fmt, MUSCLE_GROUPS, num, pace } from "@/lib/training";
import { logSessionAction, updateSessionAction } from "@/app/training-actions";
import { fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { card, h2, NoSports, type Common, type LogData } from "./TrainingApp";

type Row = { reps: string; kg: string };
type Block = { key: string; exerciseId: string; restSec: number; target: string | null; rows: Row[] };

const hhmm = (m: number | null) => (m == null ? "" : `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const parseHHMM = (v: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
};
const kgText = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
let seq = 0;
const newKey = () => `b${++seq}`;

export function LogForm({ data, sports, routines, exercises, run, busy, today }: Common & { data: LogData }) {
  const ready = useHydrated();
  const router = useRouter();
  const src = data.source;
  const occ = data.fromOcc;
  const routineFromUrl = routines.find((r) => r.id === data.routineId) ?? null;
  const initSport = src?.sportId ?? occ?.sportId ?? routineFromUrl?.sportId ?? (sports.some((s) => s.id === data.sportId) ? data.sportId : null) ?? sports[0]?.id ?? "";
  const initRoutine = src?.routineId ?? occ?.routineId ?? routineFromUrl?.id ?? "";

  const [sportId, setSportId] = useState(initSport);
  const [routineId, setRoutineId] = useState(initRoutine);
  const [date, setDate] = useState(data.mode === "edit" && src ? src.date : occ?.date ?? today);
  const [start, setStart] = useState(hhmm(data.mode === "edit" && src ? src.startMin : occ?.startMin ?? null));
  const sport = sports.find((s) => s.id === sportId);
  const [duration, setDuration] = useState(String(src?.durationMin ?? occ?.durationMin ?? sport?.minutesPerSession ?? 60));
  const [effort, setEffort] = useState(src?.effort ? String(src.effort) : "");
  const [notes, setNotes] = useState(data.mode === "edit" ? src?.notes ?? "" : "");
  const [metrics, setMetrics] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(src?.metrics ?? {}).map(([k, v]) => [k, String(v).replace(".", ",")])));
  const [blocks, setBlocks] = useState<Block[]>(() => (src ? fromSession(src) : initRoutine ? fromRoutine(initRoutine) : []));
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [timer, setTimer] = useState<{ until: number; label: string } | null>(null);
  const [now, setNow] = useState(0);

  function fromSession(s: NonNullable<LogData["source"]>): Block[] {
    const out: Block[] = [];
    for (const x of s.sets) {
      let b = out.find((o) => o.exerciseId === x.exerciseId);
      if (!b) { b = { key: newKey(), exerciseId: x.exerciseId, restSec: x.restSec ?? 90, target: null, rows: [] }; out.push(b); }
      b.rows.push({ reps: String(x.reps), kg: kgText(x.weightKg) });
    }
    return out;
  }
  function fromRoutine(id: string): Block[] {
    const r = routines.find((x) => x.id === id);
    if (!r) return [];
    return r.items.map((i) => {
      const last = data.lastSets[i.exerciseId];
      const kg = i.weightKg ?? last?.sets.find((s) => s.weightKg != null)?.weightKg ?? null;
      return {
        key: newKey(), exerciseId: i.exerciseId, restSec: i.restSec,
        target: `${i.sets} × ${i.repsMin === i.repsMax ? i.repsMin : `${i.repsMin}-${i.repsMax}`}${i.weightKg != null ? ` · ${fmt(i.weightKg, 2)} kg` : ""}`,
        rows: Array.from({ length: i.sets }, (_, n) => ({ reps: String(last?.sets[n]?.reps ?? i.repsMax), kg: kgText(kg) })),
      };
    });
  }

  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= timer.until) {
        clearInterval(id);
        navigator.vibrate?.([200, 100, 200]);
      }
    }, 250);
    return () => clearInterval(id);
  }, [timer]);

  const byGroup = useMemo(() => MUSCLE_GROUPS.map((g) => ({ g, list: exercises.filter((e) => e.muscleGroup === g) })).filter((x) => x.list.length), [exercises]);
  if (!sports.length) return <NoSports />;

  const gym = sport?.kind === "gimnasio";
  const sportRoutines = routines.filter((r) => r.sportId === sportId);
  const exName = (id: string) => exercises.find((e) => e.id === id)?.name ?? "Ejercicio";
  const setBlock = (key: string, fn: (b: Block) => Block) => setBlocks((bs) => bs.map((b) => (b.key === key ? fn(b) : b)));
  const durationMin = Math.round(num(duration) ?? 0);
  const distance = num(metrics.distancia);
  const distUnit = sport?.metrics.find((m) => m.key === "distancia")?.unit;
  const paceText = distUnit === "km" ? pace(distance, durationMin) : null;
  const suggestions = data.mode === "new" && !occ ? data.planned.filter((p) => !p.logged && !p.done) : [];

  const chooseRoutine = (id: string) => {
    setRoutineId(id);
    if (id && (!blocks.length || window.confirm("¿Cargar los ejercicios de esta rutina? Se sustituyen los que hay en el formulario."))) setBlocks(fromRoutine(id));
    const r = routines.find((x) => x.id === id);
    if (r && !src && !occ) {
      const est = r.items.reduce((a, i) => a + i.sets * (45 + i.restSec), 0) / 60;
      if (est > 0) setDuration(String(Math.max(20, Math.round(est / 5) * 5)));
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!durationMin || durationMin < 1) { setError("Indica cuánto duró el entrenamiento (en minutos)."); return; }
    const sets = gym ? blocks.flatMap((b) => b.rows.filter((r) => r.reps.trim() !== "").map((r) => ({ exerciseId: b.exerciseId, reps: Math.round(num(r.reps) ?? -1), weightKg: r.kg.trim() === "" ? null : num(r.kg), restSec: b.restSec }))) : [];
    if (sets.some((s) => s.reps < 0 || Number.isNaN(s.reps) || (s.weightKg != null && s.weightKg < 0))) { setError("Revisa las repeticiones y los pesos: tienen que ser números."); return; }
    const m: Record<string, number> = {};
    for (const def of sport?.metrics ?? []) {
      const v = metrics[def.key];
      if (v == null || v.trim() === "") continue;
      const n = num(v);
      if (n == null || n < 0) { setError(`«${def.label}» tiene que ser un número.`); return; }
      m[def.key] = n;
    }
    const startMin = start ? parseHHMM(start) : null;
    if (start && startMin == null) { setError("Hora no válida."); return; }
    const input = {
      sportId, routineId: gym && routineId ? routineId : null, date, startMin, durationMin, effort: effort ? Number(effort) : null,
      notes: notes.trim() || null, metrics: m, sets, occurrenceKey: data.mode === "new" && occ && !occ.logged ? occ.key : null,
    };
    const r = await run(() => (data.mode === "edit" && src ? updateSessionAction(src.id, input) : logSessionAction(input)));
    if (r?.ok) router.push("/entrenamientos?tab=historial", { scroll: true });
    else if (r && !r.ok) setError(r.error);
  };

  const left = timer ? Math.max(0, Math.ceil((timer.until - now) / 1000)) : 0;

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label="Registrar entrenamiento">
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900">
          <span>¿Es uno de tu calendario?</span>
          {suggestions.map((p) => (
            <Link key={p.key} className="btn h-8 bg-white" href={`/entrenamientos?tab=registrar&occ=${encodeURIComponent(p.key)}&fecha=${p.date}`}>
              {p.title} · {p.date === today ? "hoy" : DOW_SHORT[weekday(p.date)].toLowerCase()} {formatMinutes(p.startMin)}
            </Link>
          ))}
        </div>
      )}
      {occ && data.mode === "new" && (
        <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          {occ.logged ? <>Este entrenamiento del calendario ya está registrado. <Link className="underline" href={`/entrenamientos?tab=registrar&edit=${occ.logged}`}>Editarlo</Link></>
            : <>Del calendario: <strong>{occ.title}</strong>, {longDate(occ.date).toLowerCase()} a las {formatMinutes(occ.startMin)}. Al guardarlo se marcará como hecho.</>}
        </p>
      )}
      {data.mode === "edit" && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Editando el entrenamiento del {longDate(src!.date).toLowerCase()}.</p>}

      <section className={card} aria-labelledby="h-datos">
        <h2 id="h-datos" className={h2}>{data.mode === "edit" ? "Editar entrenamiento" : "Nuevo entrenamiento"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={fieldLabel}>Deporte
            <select className="input" value={sportId} onChange={(e) => { setSportId(e.target.value); setRoutineId(""); setBlocks([]); setMetrics({}); }}>
              {sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          {gym && (
            <label className={fieldLabel}>Rutina
              <select className="input" value={routineId} onChange={(e) => chooseRoutine(e.target.value)}>
                <option value="">Sin rutina (elijo los ejercicios)</option>
                {sportRoutines.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
          )}
          <label className={fieldLabel}>Día<input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label className={fieldLabel}>Hora de inicio (opcional)<input type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className={fieldLabel}>Duración (minutos)<input className="input" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} required /></label>
          <label className={fieldLabel}>Esfuerzo (1 = muy suave, 10 = máximo)
            <select className="input" value={effort} onChange={(e) => setEffort(e.target.value)}>
              <option value="">Sin indicar</option>
              {Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
        </div>
        {!gym && (sport?.metrics.length ?? 0) > 0 && (
          <div className="grid gap-3 sm:grid-cols-3">
            {sport!.metrics.map((m) => (
              <label key={m.key} className={fieldLabel}>{m.label}{m.unit ? ` (${m.unit})` : ""}
                <input className="input" inputMode="decimal" value={metrics[m.key] ?? ""} onChange={(e) => setMetrics({ ...metrics, [m.key]: e.target.value })} />
              </label>
            ))}
          </div>
        )}
        {paceText && <p className="text-sm">Ritmo medio: <strong data-testid="pace">{paceText}</strong></p>}
        {!gym && !sport?.metrics.length && <p className="text-xs text-muted">Puedes añadir métricas propias a este deporte (distancia, goles…) en «Deportes».</p>}
        <label className={fieldLabel}>Notas (cómo te has sentido, molestias…)<textarea className="input min-h-16 py-2" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
      </section>

      {gym && (
        <section className={card} aria-labelledby="h-ejercicios">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="h-ejercicios" className={h2}>Ejercicios y series</h2>
            {timer && (
              <span className={clsx("ml-auto flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold", left ? "bg-indigo-50 text-indigo-900" : "bg-emerald-100 text-emerald-900")} role="timer" aria-live="polite">
                <Timer size={15} aria-hidden />{left ? `${timer.label}: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "¡A por la siguiente serie!"}
                <button type="button" aria-label="Parar el descanso" onClick={() => setTimer(null)}><X size={14} /></button>
              </span>
            )}
          </div>
          {!blocks.length && <p className="text-sm text-muted">Elige una rutina o añade ejercicios uno a uno.</p>}
          {blocks.map((b, bi) => {
            const last = data.lastSets[b.exerciseId];
            return (
              <div key={b.key} className="flex flex-col gap-2 rounded-xl border border-line p-3" role="group" aria-label={exName(b.exerciseId)}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{exName(b.exerciseId)}</p>
                  {b.target && <span className="text-xs text-muted">Objetivo: {b.target}</span>}
                  <span className="flex-1" />
                  <button type="button" className="btn h-8 px-2" aria-label="Subir" disabled={bi === 0} onClick={() => setBlocks((bs) => { const c = [...bs]; [c[bi - 1], c[bi]] = [c[bi], c[bi - 1]]; return c; })}><ArrowUp size={14} /></button>
                  <button type="button" className="btn h-8 px-2" aria-label="Bajar" disabled={bi === blocks.length - 1} onClick={() => setBlocks((bs) => { const c = [...bs]; [c[bi + 1], c[bi]] = [c[bi], c[bi + 1]]; return c; })}><ArrowDown size={14} /></button>
                  <button type="button" className="btn h-8 px-2" aria-label={`Quitar ${exName(b.exerciseId)}`} onClick={() => setBlocks((bs) => bs.filter((x) => x.key !== b.key))}><Trash2 size={14} /></button>
                </div>
                {last && <p className="text-xs text-muted">Última vez ({longDate(last.date).toLowerCase()}): {last.sets.map((s) => `${s.reps}×${s.weightKg == null ? "PC" : fmt(s.weightKg, 2)}`).join(", ")}</p>}
                <div className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2 text-xs text-muted">
                  <span>Serie</span><span>Repeticiones</span><span>Peso (kg)</span><span />
                </div>
                {b.rows.map((r, ri) => (
                  <div key={ri} className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2">
                    <span className="text-center text-sm font-semibold">{ri + 1}</span>
                    <input className="input h-10" inputMode="numeric" aria-label={`Repeticiones serie ${ri + 1} de ${exName(b.exerciseId)}`} value={r.reps}
                      onChange={(e) => setBlock(b.key, (x) => ({ ...x, rows: x.rows.map((y, j) => (j === ri ? { ...y, reps: e.target.value } : y)) }))} />
                    <input className="input h-10" inputMode="decimal" placeholder="Peso corporal" aria-label={`Peso serie ${ri + 1} de ${exName(b.exerciseId)}`} value={r.kg}
                      onChange={(e) => setBlock(b.key, (x) => ({ ...x, rows: x.rows.map((y, j) => (j === ri ? { ...y, kg: e.target.value } : y)) }))} />
                    <button type="button" className="btn h-9 border-transparent px-1.5" aria-label={`Quitar serie ${ri + 1}`} onClick={() => setBlock(b.key, (x) => ({ ...x, rows: x.rows.filter((_, j) => j !== ri) }))}><X size={14} /></button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="btn h-8" onClick={() => setBlock(b.key, (x) => ({ ...x, rows: [...x.rows, x.rows[x.rows.length - 1] ?? { reps: "10", kg: "" }] }))}><Plus size={14} aria-hidden />Serie</button>
                  <button type="button" className="btn h-8" onClick={() => { setNow(Date.now()); setTimer({ until: Date.now() + b.restSec * 1000, label: `Descanso ${exName(b.exerciseId)}` }); }}>
                    <Timer size={14} aria-hidden />Descanso {Math.floor(b.restSec / 60)}:{String(b.restSec % 60).padStart(2, "0")}
                  </button>
                  <label className="flex items-center gap-1 text-xs text-muted">Descanso (s)
                    <input className="input h-8 w-20" inputMode="numeric" value={b.restSec} onChange={(e) => setBlock(b.key, (x) => ({ ...x, restSec: Math.min(1800, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)) }))} />
                  </label>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <select className="input min-w-0 flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Ejercicio para añadir">
              <option value="">Elige un ejercicio…</option>
              {byGroup.map(({ g, list }) => <optgroup key={g} label={g}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
            </select>
            <button type="button" className="btn" disabled={!pick} onClick={() => {
              const last = data.lastSets[pick];
              setBlocks((bs) => [...bs, { key: newKey(), exerciseId: pick, restSec: 90, target: null, rows: last ? last.sets.map((s) => ({ reps: String(s.reps), kg: kgText(s.weightKg) })) : [{ reps: "10", kg: "" }, { reps: "10", kg: "" }, { reps: "10", kg: "" }] }]);
              setPick("");
            }}><Plus size={15} aria-hidden />Añadir ejercicio</button>
          </div>
          <p className="text-xs text-muted">¿Falta un ejercicio? Añádelo a tu biblioteca en «Rutinas».</p>
        </section>
      )}

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy || !ready}>{data.mode === "edit" ? "Guardar cambios" : "Guardar entrenamiento"}</button>
        <Link className="btn" href="/entrenamientos">Cancelar</Link>
      </div>
    </form>
  );
}
