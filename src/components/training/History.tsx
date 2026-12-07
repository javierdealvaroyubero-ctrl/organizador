"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Pencil } from "lucide-react";
import { formatMinutes, longDate, MONTHS } from "@/lib/dates";
import { fmt, minutesText, pace, volume } from "@/lib/training";
import { deleteSessionAction } from "@/app/training-actions";
import { ConfirmButton } from "../Panel";
import { card, NoSports, type Common, type Run, type SessionRow, type Sport } from "./TrainingApp";

export function History({ sessions, sportId, sports, run, busy, today }: Common & { sessions: SessionRow[]; sportId: string | null }) {
  const router = useRouter();
  if (!sports.length) return <NoSports />;
  const months = new Map<string, SessionRow[]>();
  for (const s of sessions) months.set(s.date.slice(0, 7), [...(months.get(s.date.slice(0, 7)) ?? []), s]);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">Deporte
          <select className="input h-9" value={sportId ?? ""} onChange={(e) => router.push(`/entrenamientos?tab=historial${e.target.value ? `&sport=${e.target.value}` : ""}`)}>
            <option value="">Todos</option>
            {sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <span className="flex-1" />
        <Link className="btn btn-primary" href="/entrenamientos?tab=registrar">Registrar entrenamiento</Link>
      </div>
      {!sessions.length && <div className={card}><p className="text-sm text-muted">Aún no hay entrenamientos registrados{sportId ? " de este deporte" : ""}.</p></div>}
      {[...months.entries()].map(([ym, list]) => (
        <section key={ym} className="flex flex-col gap-2" aria-label={`${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`}>
          <h2 className="text-sm font-semibold capitalize text-muted">{MONTHS[+ym.slice(5) - 1]} {ym.slice(0, 4)} · {list.length} {list.length === 1 ? "entrenamiento" : "entrenamientos"} · {minutesText(list.reduce((a, s) => a + s.durationMin, 0))}</h2>
          <div className="grid gap-3 md:grid-cols-2" data-testid="history-list">
            {list.map((s) => <SessionCard key={s.id} s={s} sports={sports} run={run} busy={busy} today={today} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Un entrenamiento registrado, con sus series o sus métricas. */
export function SessionCard({ s, sports, run, busy }: { s: SessionRow; sports: Sport[]; run: Run; busy: boolean; today: string }) {
  const sport = sports.find((x) => x.id === s.sportId);
  const byEx = new Map<string, SessionRow["sets"]>();
  for (const x of s.sets) byEx.set(x.exercise, [...(byEx.get(x.exercise) ?? []), x]);
  const vol = volume(s.sets);
  const km = sport?.metrics.find((m) => m.key === "distancia")?.unit === "km" ? s.metrics.distancia ?? null : null;
  const p = pace(km, s.durationMin);
  return (
    <article className="card flex flex-col gap-2" data-testid="session-card" aria-label={`${s.sport} ${longDate(s.date)}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
        <h3 className="font-semibold">{s.sport}{s.routine ? `: ${s.routine}` : ""}</h3>
        <span className="text-xs text-muted">{longDate(s.date)}{s.startMin != null ? ` · ${formatMinutes(s.startMin)}` : ""}</span>
      </div>
      <p className="text-sm text-[#3b3e47]">
        {minutesText(s.durationMin)}{s.effort ? ` · esfuerzo ${s.effort}/10` : ""}{vol ? ` · volumen ${fmt(vol, 0)} kg` : ""}{s.occurrenceKey ? " · del calendario" : ""}
      </p>
      {byEx.size > 0 && (
        <ul className="flex flex-col gap-0.5 text-sm">
          {[...byEx.entries()].map(([name, sets]) => (
            <li key={name}><span className="font-medium">{name}:</span> <span className="text-muted">{sets.map((x) => `${x.reps}×${x.weightKg == null ? "PC" : `${fmt(x.weightKg, 2)}`}`).join(", ")}{sets.some((x) => x.weightKg != null) ? " kg" : ""}</span></li>
          ))}
        </ul>
      )}
      {Object.keys(s.metrics).length > 0 && (
        <p className="text-sm">{Object.entries(s.metrics).map(([k, v]) => {
          const m = sport?.metrics.find((x) => x.key === k);
          return `${m?.label ?? k}: ${fmt(v, 2)}${m?.unit ? ` ${m.unit}` : ""}`;
        }).join(" · ")}{p ? ` · ritmo ${p}` : ""}</p>
      )}
      {s.notes && <p className="whitespace-pre-wrap text-sm text-muted">{s.notes}</p>}
      <div className="flex flex-wrap gap-2">
        <Link className="btn h-8" href={`/entrenamientos?tab=registrar&edit=${s.id}`}><Pencil size={14} aria-hidden />Editar</Link>
        <Link className="btn h-8" href={`/entrenamientos?tab=registrar&repeat=${s.id}`}><Copy size={14} aria-hidden />Repetir</Link>
        <ConfirmButton small disabled={busy} confirm="¿Eliminar este entrenamiento? Podrás deshacerlo justo después." onConfirm={() => run(() => deleteSessionAction(s.id))}>Eliminar</ConfirmButton>
      </div>
    </article>
  );
}
