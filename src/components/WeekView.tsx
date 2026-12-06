"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Lock, Repeat, X } from "lucide-react";
import clsx from "clsx";
import { addDays, DOW_SHORT, formatMinutes, longDate, parseISO, weekRangeLabel } from "@/lib/dates";
import { layoutLanes, type Occurrence } from "@/lib/occurrences";
import { colorFor } from "@/lib/colors";
import { ink, mix, tint } from "@/lib/defaults";
import { LoadDemoButton } from "./DemoButtons";

type Cat = { id: string; key: string; name: string; color: string };
type Subj = { id: string; name: string; color: string };
type Prefs = { dayStartMin: number; dayEndMin: number; slotMinutes: number };

const PX_PER_HOUR: Record<number, number> = { 15: 76, 30: 56, 60: 44 };
const KIND_LABEL = { recurrente: "Recurrente", puntual: "Puntual", planificable: "Planificable" } as const;

export function WeekView({ monday, today, prefs, categories, subjects, occurrences }: {
  monday: string; today: string; prefs: Prefs; categories: Cat[]; subjects: Subj[]; occurrences: Occurrence[];
}) {
  const [selected, setSelected] = useState<Occurrence | null>(null);
  const pxh = PX_PER_HOUR[prefs.slotMinutes] ?? 56;
  const { dayStartMin: sm, dayEndMin: em } = prefs;
  const gridH = ((em - sm) / 60) * pxh;
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const hours: number[] = [];
  for (let h = Math.ceil(sm / 60); h < em / 60; h++) hours.push(h);
  const conflicts = occurrences.filter((o) => o.conflictWith.length);
  const pairs = conflicts.flatMap((a) => a.conflictWith.filter((k) => k > a.key).map((k) => [a, occurrences.find((o) => o.key === k)!] as const));
  const nowMin = (() => { const d = new Date(); const p = new Intl.DateTimeFormat("es-ES", { hour: "numeric", minute: "numeric", hour12: false, timeZone: "Europe/Madrid" }).formatToParts(d); const h = Number(p.find((x) => x.type === "hour")!.value), m = Number(p.find((x) => x.type === "minute")!.value); const v = h * 60 + m; return v < sm ? v + 1440 : v; })();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pt-4 pb-3 md:px-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <Link className="btn w-9 justify-center px-0" href={`/calendario?semana=${addDays(monday, -7)}`} aria-label="Semana anterior"><ChevronLeft size={18} /></Link>
          <Link className="btn" href="/calendario">Hoy</Link>
          <Link className="btn w-9 justify-center px-0" href={`/calendario?semana=${addDays(monday, 7)}`} aria-label="Semana siguiente"><ChevronRight size={18} /></Link>
        </div>
        <h1 className="min-w-48 text-xl font-semibold tracking-tight">{weekRangeLabel(monday)}</h1>
        <div className="inline-flex rounded-[10px] bg-[#efeff3] p-[3px]" role="group" aria-label="Vista">
          {["Día", "Semana", "Mes", "Año"].map((v) => (
            <button key={v} disabled={v !== "Semana"} title={v !== "Semana" ? "Disponible en la Fase 2" : undefined}
              className={clsx("h-[30px] rounded-lg px-3 text-[13px] font-medium", v === "Semana" ? "bg-white shadow-sm" : "text-[#9a9da8]")}>{v}</button>
          ))}
        </div>
        {pairs.length > 0 && (
          <span className="flex flex-wrap items-center gap-1.5 rounded-full border border-red-200 bg-red-50 py-0.5 pr-1 pl-2.5 text-[12.5px] text-red-800" role="status">
            <AlertTriangle size={15} aria-hidden /><strong>{pairs.length === 1 ? "1 conflicto:" : `${pairs.length} conflictos:`}</strong>
            {pairs.map(([a, b]) => (
              <button key={a.key + b.key} onClick={() => setSelected(a)} className="rounded px-1.5 py-0.5 underline">{a.title} y {b.title} ({DOW_SHORT[(parseISO(a.date).getUTCDay() + 6) % 7].toLowerCase()} {parseISO(a.date).getUTCDate()})</button>
            ))}
          </span>
        )}
      </div>

      {occurrences.length === 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm text-indigo-900">
          <span className="flex-1">Esta semana está vacía. En la Fase 2 podrás crear actividades pulsando un hueco. Para ver cómo queda, carga los datos de demostración.</span>
          <LoadDemoButton />
        </div>
      )}

      <div className="min-h-[360px] flex-1 overflow-auto rounded-2xl border border-line bg-white">
        <div className="min-w-[700px]">
          <div className="sticky top-0 z-10 grid border-b border-line bg-white" style={{ gridTemplateColumns: "56px repeat(7, minmax(0, 1fr))" }}>
            <div className="sticky left-0 bg-white" />
            {days.map((d, i) => {
              const isToday = d === today;
              return (
                <div key={d} className="flex flex-col items-center gap-0.5 border-l border-[#f0f0f3] pt-2 pb-1.5" aria-current={isToday ? "date" : undefined}>
                  <span className={clsx("text-[11.5px] font-semibold uppercase tracking-wide", isToday ? "text-indigo-700" : "text-[#6b6f7b]")}>{DOW_SHORT[i]}</span>
                  <span className={clsx("flex size-[34px] items-center justify-center rounded-full text-[19px] font-semibold", isToday && "bg-brand text-white")}>{parseISO(d).getUTCDate()}</span>
                </div>
              );
            })}
          </div>
          <div className="grid" style={{ gridTemplateColumns: "56px repeat(7, minmax(0, 1fr))" }}>
            <div className="sticky left-0 z-[6] bg-white" style={{ height: gridH }}>
              {hours.map((h) => (
                <span key={h} className="absolute right-2 left-0 -translate-y-1/2 text-right text-[11px] text-[#6b6f7b]" style={{ top: Math.max(((h * 60 - sm) / 60) * pxh, 7) }}>{formatMinutes(h * 60)}</span>
              ))}
            </div>
            {days.map((d) => {
              const list = occurrences.filter((o) => o.date === d);
              const lanes = layoutLanes(list);
              return (
                <div key={d} data-testid={`day-${d}`} className="relative border-l border-[#ececf0]"
                  style={{ height: gridH, backgroundImage: "linear-gradient(to bottom, #e6e6eb 1px, transparent 1px), linear-gradient(to bottom, #f4f4f6 1px, transparent 1px)", backgroundSize: `100% ${pxh}px, 100% ${(pxh * prefs.slotMinutes) / 60}px` }}>
                  {list.map((o) => {
                    const st = Math.max(o.startMin, sm), en = Math.min(o.startMin + o.durationMin, em);
                    if (en <= st) return null;
                    const top = ((st - sm) / 60) * pxh, h = Math.max(((en - st) / 60) * pxh - 2, 18);
                    const l = lanes.get(o.key) ?? { lane: 0, lanes: 1 };
                    const color = colorFor(o, categories, subjects);
                    const conflict = o.conflictWith.length > 0;
                    return (
                      <button key={o.key} onClick={() => setSelected(o)}
                        aria-label={`${o.title}, ${formatMinutes(o.startMin)} a ${formatMinutes(o.startMin + o.durationMin)}, ${KIND_LABEL[o.kind]}${o.done ? ", completada" : ""}${conflict ? ", con conflicto" : ""}${o.cancelled ? ", cancelada" : ""}`}
                        className={clsx("absolute flex flex-col overflow-hidden rounded-[7px] border px-1.5 py-[3px] text-left text-xs leading-tight transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand", o.kind === "planificable" || o.cancelled ? "border-dashed" : "border-solid")}
                        style={{
                          top, height: h, left: `calc(${(l.lane / l.lanes) * 100}% + 2px)`, width: `calc(${100 / l.lanes}% - 4px)`,
                          background: o.cancelled ? "repeating-linear-gradient(135deg,#f5f5f7 0 6px,#fff 6px 12px)" : tint(color),
                          color: o.cancelled ? "#6b6f7b" : ink(color), borderColor: o.cancelled ? "#d6d7dd" : mix(color, "#ffffff", 0.35),
                          boxShadow: conflict ? "0 0 0 2px #dc2626" : undefined, opacity: o.done ? 0.62 : 1, zIndex: o.cancelled ? 1 : 2,
                        }}>
                        <span className="flex min-w-0 items-center gap-1 font-semibold">
                          {conflict && <AlertTriangle size={12} className="flex-none text-red-600" aria-hidden />}
                          <span className={clsx("min-w-0 flex-1 truncate", (o.done || o.cancelled) && "line-through")}>{o.title}</span>
                          {o.kind === "recurrente" && !o.cancelled && <Repeat size={11} className="flex-none opacity-70" aria-hidden />}
                        </span>
                        {h >= 34 && <span className="truncate opacity-85">{o.cancelled ? "Cancelada" : `${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)}`}</span>}
                      </button>
                    );
                  })}
                  {d === today && nowMin >= sm && nowMin <= em && (
                    <div className="pointer-events-none absolute right-0 -left-px z-[7] h-0.5 bg-red-600" style={{ top: ((nowMin - sm) / 60) * pxh }}>
                      <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-red-600" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {selected && (
        <>
          <button aria-label="Cerrar" onClick={() => setSelected(null)} className="fixed inset-0 z-40 bg-black/25" />
          <aside aria-label="Detalles de la actividad" className="fixed inset-y-0 right-0 bottom-16 z-50 flex w-full flex-col bg-white shadow-2xl md:bottom-0 md:w-[400px]">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3.5">
              <span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: tint(colorFor(selected, categories, subjects)), color: ink(colorFor(selected, categories, subjects)) }}>
                {selected.locked && selected.subjectId ? `Clase · ${subjects.find((s) => s.id === selected.subjectId)?.name}` : categories.find((c) => c.id === selected.categoryId)?.name}
              </span>
              <span className="rounded-full border border-line px-2.5 py-1 text-xs">{KIND_LABEL[selected.kind]}</span>
              <span className="flex-1" />
              <button className="btn border-transparent px-2" onClick={() => setSelected(null)} aria-label="Cerrar detalles"><X size={18} /></button>
            </div>
            <div className="flex flex-col gap-3 p-4">
              <h2 className="text-lg font-semibold">{selected.title}</h2>
              <p className="text-sm text-muted">{longDate(selected.date)} · {formatMinutes(selected.startMin)}–{formatMinutes(selected.startMin + selected.durationMin)}</p>
              {selected.cancelled && <p className="rounded-xl bg-[#f4f4f6] p-3 text-sm"><strong>Cancelada solo este día.</strong> {selected.cancelReason}</p>}
              {selected.conflictWith.length > 0 && (
                <p className="flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><AlertTriangle size={16} className="mt-0.5 flex-none" aria-hidden />
                  Se solapa con {selected.conflictWith.map((k) => occurrences.find((o) => o.key === k)?.title).join(" y ")}.</p>
              )}
              {selected.locked && <p className="flex items-center gap-2 text-sm text-muted"><Lock size={14} aria-hidden />Clase del horario escolar: es fija y se repite cada semana.</p>}
              <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">Editar, mover, completar y cancelar desde aquí llega en la Fase 2.</p>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
