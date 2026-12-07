"use client";

import { useState } from "react";
import { Target, Trophy } from "lucide-react";
import { addDays, longDate, startOfWeek } from "@/lib/dates";
import { fmt, minutesText, num } from "@/lib/training";
import { updateExerciseAction } from "@/app/training-actions";
import { BarChart, LineChart } from "../charts";
import { fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { card, h2, NoSports, type Common, type ExerciseStats, type Run, type SessionRow } from "./TrainingApp";

const short = (d: string) => `${+d.slice(8, 10)}/${+d.slice(5, 7)}`;

export function Progress({ stats, sessions, sports, exercises, run, busy, today }: Common & { stats: ExerciseStats[]; sessions: SessionRow[] }) {
  const [exId, setExId] = useState(stats[0]?.exerciseId ?? "");
  if (!sports.length) return <NoSports />;
  const monday = startOfWeek(today);
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(monday, -7 * (11 - i)));
  const perWeek = weeks.map((w) => {
    const list = sessions.filter((s) => s.date >= w && s.date <= addDays(w, 6));
    return { label: short(w), value: list.reduce((a, s) => a + s.durationMin, 0), detail: `${list.length} ${list.length === 1 ? "entrenamiento" : "entrenamientos"}` };
  });
  const st = stats.find((s) => s.exerciseId === exId) ?? stats[0];
  const ex = exercises.find((e) => e.id === st?.exerciseId);
  const others = sports.filter((s) => s.kind !== "gimnasio" && s.metrics.length);
  const monthStart = `${today.slice(0, 7)}-01`;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card} aria-labelledby="h-semanas">
        <h2 id="h-semanas" className={h2}>Minutos entrenados por semana</h2>
        <BarChart points={perWeek} unit="min" name="Minutos" />
        <p className="text-xs text-muted">Últimas 12 semanas, todos los deportes. Esta semana: {minutesText(perWeek[perWeek.length - 1].value)}.</p>
      </section>

      <section className={card} aria-labelledby="h-marcas">
        <h2 id="h-marcas" className={h2}>Tus marcas</h2>
        {stats.length ? (
          <ul className="flex flex-col gap-1.5 text-sm">
            {stats.map((s) => (
              <li key={s.exerciseId} className="flex items-center gap-2">
                <Trophy size={14} className="flex-none text-amber-500" aria-hidden />
                <button className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => setExId(s.exerciseId)}>{s.name}</button>
                <span className="text-muted">{s.best ? `${s.best.reps} × ${s.best.kg == null ? "PC" : `${fmt(s.best.kg, 2)} kg`}` : "—"}</span>
                {s.best?.e1rm != null && <span className="w-24 text-right text-xs text-muted">≈ {fmt(s.best.e1rm)} kg 1RM</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">Cuando registres series de gimnasio verás aquí tu mejor marca de cada ejercicio.</p>}
        <p className="text-xs text-muted">1RM: peso estimado que podrías levantar una sola vez (fórmula de Epley). Es orientativo: no hace falta probarlo.</p>
      </section>

      {st && (
        <section className={`${card} lg:col-span-2`} aria-labelledby="h-ejercicio">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="h-ejercicio" className={h2}>Evolución por ejercicio</h2>
            <span className="flex-1" />
            <select className="input h-9" value={st.exerciseId} onChange={(e) => setExId(e.target.value)} aria-label="Ejercicio">
              {stats.map((s) => <option key={s.exerciseId} value={s.exerciseId}>{s.name}</option>)}
            </select>
          </div>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
            {st.points.some((p) => p.e1rm != null)
              ? <LineChart name={`${st.name}: 1RM estimado`} unit="kg" target={st.targetKg} points={st.points.filter((p) => p.e1rm != null).map((p) => ({ label: short(p.date), value: p.e1rm!, detail: `mejor serie ${p.bestReps} × ${fmt(p.bestKg, 2)} kg · ${p.sets} series` }))} />
              : <LineChart name={`${st.name}: repeticiones`} unit="reps" target={st.targetReps} points={st.points.map((p) => ({ label: short(p.date), value: p.bestReps, detail: `${p.sets} series` }))} />}
            <div className="flex flex-col gap-2 text-sm">
              <p>Mejor marca: <strong>{st.best ? `${st.best.reps} × ${st.best.kg == null ? "peso corporal" : `${fmt(st.best.kg, 2)} kg`}` : "—"}</strong>{st.best ? <span className="text-xs text-muted"> ({longDate(st.best.date).toLowerCase()})</span> : null}</p>
              <p>Sesiones con este ejercicio: <strong>{st.points.length}</strong></p>
              {st.points.length >= 2 && st.points[0].e1rm != null && st.points[st.points.length - 1].e1rm != null && (
                <p>Desde el principio: <strong>{fmt(st.points[st.points.length - 1].e1rm! - st.points[0].e1rm!, 1)} kg</strong> de 1RM estimado</p>
              )}
              {ex && <TargetForm exId={ex.id} name={ex.name} targetKg={ex.targetKg} targetReps={ex.targetReps} best={st.best} run={run} busy={busy} />}
            </div>
          </div>
        </section>
      )}

      {others.map((sp) => {
        const list = sessions.filter((s) => s.sportId === sp.id).slice().reverse();
        const main = sp.metrics[0];
        const pts = list.filter((s) => s.metrics[main.key] != null).map((s) => ({ label: short(s.date), value: s.metrics[main.key], detail: `${s.durationMin} min` }));
        const month = list.filter((s) => s.date >= monthStart);
        const paceKm = sp.metrics.find((m) => m.key === "distancia" && m.unit === "km");
        const pacePts = paceKm ? list.filter((s) => (s.metrics.distancia ?? 0) > 0).map((s) => ({ label: short(s.date), value: Math.round((s.durationMin / s.metrics.distancia) * 100) / 100, detail: `${fmt(s.metrics.distancia, 2)} km en ${s.durationMin} min` })) : [];
        return (
          <section key={sp.id} className={card} aria-label={`Progreso de ${sp.name}`}>
            <h2 className={h2}>{sp.name}</h2>
            <p className="text-sm">Este mes: <strong>{month.length}</strong> {month.length === 1 ? "sesión" : "sesiones"} · {minutesText(month.reduce((a, s) => a + s.durationMin, 0))}
              {sp.metrics.map((m) => {
                const sum = month.reduce((a, s) => a + (s.metrics[m.key] ?? 0), 0);
                return sum ? ` · ${fmt(sum, 2)} ${m.unit || m.label.toLowerCase()}` : "";
              }).join("")}</p>
            {pts.length ? <LineChart name={`${main.label}${main.unit ? ` (${main.unit})` : ""}`} unit={main.unit} points={pts} /> : <p className="text-sm text-muted">Apunta «{main.label}» al registrar tus sesiones para ver su evolución.</p>}
            {pacePts.length > 1 && <><p className="text-xs font-medium text-muted">Ritmo (minutos por km; menos es mejor)</p><LineChart name="Ritmo" unit="min/km" points={pacePts} /></>}
          </section>
        );
      })}
    </div>
  );
}

function TargetForm({ exId, name, targetKg, targetReps, best, run, busy }: { exId: string; name: string; targetKg: number | null; targetReps: number | null; best: ExerciseStats["best"]; run: Run; busy: boolean }) {
  const ready = useHydrated();
  const [kg, setKg] = useState(targetKg == null ? "" : String(targetKg).replace(".", ","));
  const [reps, setReps] = useState(targetReps == null ? "" : String(targetReps));
  const pct = targetKg && best?.kg ? Math.min(100, Math.round((best.kg / targetKg) * 100)) : null;
  return (
    <form key={exId} className="flex flex-col gap-2 rounded-xl bg-[#f6f6f9] p-3" aria-label={`Marca objetivo de ${name}`} onSubmit={async (e) => {
      e.preventDefault();
      await run(() => updateExerciseAction(exId, { targetKg: kg.trim() ? num(kg) : null, targetReps: reps.trim() ? Math.round(num(reps) ?? 0) : null }));
    }}>
      <p className="flex items-center gap-1.5 text-[13px] font-medium"><Target size={14} aria-hidden />Marca objetivo</p>
      <div className="grid grid-cols-2 gap-2">
        <label className={fieldLabel}>Peso (kg)<input className="input h-9" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
        <label className={fieldLabel}>Repeticiones<input className="input h-9" inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></label>
      </div>
      {pct != null && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-muted">{pct >= 100 ? "¡Objetivo conseguido!" : `Llevas el ${pct} % (${fmt(best!.kg, 2)} de ${fmt(targetKg, 2)} kg)`}</p>
        </div>
      )}
      <button className="btn h-8 self-start" disabled={busy || !ready}>Guardar objetivo</button>
    </form>
  );
}
