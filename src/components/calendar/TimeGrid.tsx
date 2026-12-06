"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Lock, Repeat, Sparkles } from "lucide-react";
import clsx from "clsx";
import { DOW_SHORT, formatMinutes, parseISO, weekday } from "@/lib/dates";
import { layoutLanes, type Occurrence } from "@/lib/occurrences";
import { colorFor } from "@/lib/colors";
import { ink, mix, tint } from "@/lib/defaults";
import { nowInCalendar } from "@/lib/time";
import { KIND_LABEL, type AllDayItem, type Cat, type Prefs, type ProposalState, type Subj } from "./types";

const PX_PER_HOUR: Record<number, number> = { 15: 76, 30: 56, 60: 44 };
const SNAP = 15;

type Drag = {
  id: string; kind: "occ" | "plan"; mode: "move" | "resize";
  date: string; startMin: number; durationMin: number;
  origDate: string; origStart: number; origDur: number; x0: number; y0: number; moved: boolean;
};

/**
 * Rejilla horaria (vista de día y de semana).
 * - Pulsar un hueco vacío: crear una actividad a esa hora.
 * - Con ratón o lápiz: arrastrar para mover, tirar del borde inferior para cambiar la duración.
 * - En pantallas táctiles, tocar abre el panel (allí se cambian día, hora y duración): así no se mueve nada sin querer al hacer scroll.
 */
export function TimeGrid({
  days, today, prefs, occurrences, allDay, categories, subjects, proposal, dayHref,
  onCreate, onSelect, onSelectAllDay, onMove, onProposalMove,
}: {
  days: string[]; today: string; prefs: Prefs; occurrences: Occurrence[]; allDay: AllDayItem[];
  categories: Cat[]; subjects: Subj[]; proposal: ProposalState | null; dayHref?: (d: string) => string;
  onCreate: (date: string, startMin: number) => void;
  onSelect: (key: string) => void;
  onSelectAllDay: (id: string) => void;
  onMove: (o: Occurrence, date: string, startMin: number, durationMin: number) => void;
  onProposalMove: (itemId: string, date: string, startMin: number, durationMin: number) => void;
}) {
  const pxh = PX_PER_HOUR[prefs.slotMinutes] ?? 56;
  const { dayStartMin: sm, dayEndMin: em, slotMinutes } = prefs;
  const gridH = ((em - sm) / 60) * pxh;
  const hours: number[] = [];
  for (let h = Math.ceil(sm / 60); h < em / 60; h++) hours.push(h);
  const cols = `56px repeat(${days.length}, minmax(0, 1fr))`;
  const single = days.length === 1;

  const colRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragRef = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [nowMin, setNowMin] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNowMin(nowInCalendar(sm));
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [sm]);

  // En reorganización, las actividades que se van a recolocar se ven en su sitio propuesto (no en el antiguo)
  const replaced = new Set(proposal?.placements.map((p) => p.itemId) ?? []);
  const planBlocks: Occurrence[] = (proposal?.placements ?? []).map((p) => {
    const it = proposal!.items.find((i) => i.id === p.itemId)!;
    return {
      key: `plan:${p.itemId}`, source: "activity", seriesId: null, title: it.title, categoryId: it.categoryId, subjectId: it.subjectId,
      kind: "planificable", date: p.date, originalDate: p.date, startMin: p.startMin, durationMin: p.durationMin,
      locked: false, done: false, cancelled: false, cancelReason: null, modified: false, conflictWith: [],
    };
  });

  const startDrag = (e: React.PointerEvent, o: Occurrence, mode: Drag["mode"]) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    const isPlan = o.key.startsWith("plan:");
    if (!isPlan && (o.locked || o.cancelled)) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d: Drag = {
      id: isPlan ? o.key.slice(5) : o.key, kind: isPlan ? "plan" : "occ", mode,
      date: o.date, startMin: o.startMin, durationMin: o.durationMin,
      origDate: o.date, origStart: o.startMin, origDur: o.durationMin, x0: e.clientX, y0: e.clientY, moved: false,
    };
    dragRef.current = d;
  };

  const moveDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
    const dMin = Math.round(((dy / pxh) * 60) / SNAP) * SNAP;
    let next: Drag;
    if (d.mode === "resize") {
      next = { ...d, moved: true, durationMin: Math.max(SNAP, Math.min(d.origDur + dMin, em - d.origStart)) };
    } else {
      let date = d.date;
      colRefs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX < r.right) date = days[i];
      });
      const startMin = Math.max(sm, Math.min(d.origStart + dMin, em - d.origDur));
      next = { ...d, moved: true, date, startMin };
    }
    dragRef.current = next;
    setDrag(next);
  };

  const endDrag = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d || !d.moved) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    if (d.date === d.origDate && d.startMin === d.origStart && d.durationMin === d.origDur) return;
    if (d.kind === "plan") onProposalMove(d.id, d.date, d.startMin, d.durationMin);
    else {
      const o = occurrences.find((x) => x.key === d.id);
      if (o) onMove(o, d.date, d.startMin, d.durationMin);
    }
  };

  const clickSlot = (e: React.MouseEvent<HTMLDivElement>, date: string) => {
    if (e.target !== e.currentTarget) return;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const m = sm + Math.floor(((y / pxh) * 60) / slotMinutes) * slotMinutes;
    onCreate(date, Math.min(m, em - slotMinutes));
  };

  const catColor = (id: string) => categories.find((c) => c.id === id)?.color ?? "#64748B";

  return (
    <div className="min-h-[360px] flex-1 overflow-auto rounded-2xl border border-line bg-white" data-testid="time-grid">
      <div className={single ? "" : "min-w-[700px]"}>
        <div className={clsx("sticky top-0 z-10 border-b border-line bg-white", single && !allDay.length && "hidden")}>
          <div className={clsx("grid", single && "hidden")} style={{ gridTemplateColumns: cols }}>
            <div className="sticky left-0 bg-white" />
            {days.map((d) => {
              const isToday = d === today;
              const head = (
                <>
                  <span className={clsx("text-[11.5px] font-semibold uppercase tracking-wide", isToday ? "text-indigo-700" : "text-[#6b6f7b]")}>{DOW_SHORT[weekday(d)]}</span>
                  <span className={clsx("flex size-[34px] items-center justify-center rounded-full text-[19px] font-semibold", isToday && "bg-brand text-white")}>{parseISO(d).getUTCDate()}</span>
                </>
              );
              return dayHref && !single ? (
                <Link key={d} href={dayHref(d)} className="flex flex-col items-center gap-0.5 border-l border-[#f0f0f3] pt-2 pb-1.5 hover:bg-[#f7f7fa]" aria-current={isToday ? "date" : undefined} aria-label={`Ver el día ${parseISO(d).getUTCDate()}`}>{head}</Link>
              ) : (
                <div key={d} className="flex flex-col items-center gap-0.5 border-l border-[#f0f0f3] pt-2 pb-1.5" aria-current={isToday ? "date" : undefined}>{head}</div>
              );
            })}
          </div>
          {allDay.length > 0 && (
            <div className={clsx("grid", !single && "border-t border-[#f0f0f3]")} style={{ gridTemplateColumns: cols }} data-testid="all-day-row">
              <div className="sticky left-0 flex items-center justify-center bg-white px-1 text-center text-[10px] leading-tight text-[#6b6f7b]">Todo el día</div>
              {days.map((d) => (
                <div key={d} className="flex min-w-0 flex-col gap-0.5 border-l border-[#f0f0f3] p-0.5">
                  {allDay.filter((a) => a.date <= d && a.endDate >= d).map((a) => (
                    <button key={a.id} onClick={() => onSelectAllDay(a.id)} className="truncate rounded-md px-1.5 py-0.5 text-left text-[11.5px] font-semibold"
                      style={{ background: tint(catColor(a.categoryId)), color: ink(catColor(a.categoryId)) }} aria-label={`${a.title}, todo el día`}>{a.title}</button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid" style={{ gridTemplateColumns: cols }} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
          <div className="sticky left-0 z-[6] bg-white" style={{ height: gridH }}>
            {hours.map((h) => (
              <span key={h} className="absolute right-2 left-0 -translate-y-1/2 text-right text-[11px] text-[#6b6f7b]" style={{ top: Math.max(((h * 60 - sm) / 60) * pxh, 7) }}>{formatMinutes(h * 60)}</span>
            ))}
          </div>
          {days.map((d, di) => {
            const base = occurrences.filter((o) => !replaced.has(o.key) && !(drag?.kind === "occ" && drag.id === o.key));
            let list = [...base, ...planBlocks.filter((p) => !(drag?.kind === "plan" && `plan:${drag.id}` === p.key))].filter((o) => o.date === d);
            if (drag && drag.moved && drag.date === d) {
              const src = drag.kind === "plan" ? planBlocks.find((p) => p.key === `plan:${drag.id}`) : occurrences.find((o) => o.key === drag.id);
              if (src) list = [...list, { ...src, date: d, startMin: drag.startMin, durationMin: drag.durationMin }];
            } else if (drag && !drag.moved) {
              const src = drag.kind === "plan" ? planBlocks.find((p) => p.key === `plan:${drag.id}`) : occurrences.find((o) => o.key === drag.id);
              if (src && src.date === d) list = [...list, src];
            }
            const lanes = layoutLanes(list);
            return (
              <div key={d} ref={(el) => { colRefs.current[di] = el; }} data-testid={`day-${d}`} onClick={(e) => clickSlot(e, d)}
                className="relative cursor-cell border-l border-[#ececf0]"
                style={{ height: gridH, backgroundImage: "linear-gradient(to bottom, #e6e6eb 1px, transparent 1px), linear-gradient(to bottom, #f4f4f6 1px, transparent 1px)", backgroundSize: `100% ${pxh}px, 100% ${(pxh * slotMinutes) / 60}px` }}>
                {list.map((o) => {
                  const st = Math.max(o.startMin, sm), en = Math.min(o.startMin + o.durationMin, em);
                  if (en <= st) return null;
                  const top = ((st - sm) / 60) * pxh, h = Math.max(((en - st) / 60) * pxh - 2, 18);
                  const l = lanes.get(o.key) ?? { lane: 0, lanes: 1 };
                  const isPlan = o.key.startsWith("plan:");
                  const color = colorFor(o, categories, subjects);
                  const conflict = !isPlan && o.conflictWith.length > 0;
                  const dragging = drag?.moved && (drag.kind === "plan" ? `plan:${drag.id}` : drag.id) === o.key;
                  const draggable = isPlan || (!o.locked && !o.cancelled);
                  const label = isPlan
                    ? `Propuesta: ${o.title}, ${formatMinutes(o.startMin)} a ${formatMinutes(o.startMin + o.durationMin)}`
                    : `${o.title}, ${formatMinutes(o.startMin)} a ${formatMinutes(o.startMin + o.durationMin)}, ${KIND_LABEL[o.kind]}${o.done ? ", completada" : ""}${conflict ? ", con conflicto" : ""}${o.cancelled ? ", cancelada" : ""}`;
                  return (
                    <button key={o.key} type="button" data-key={o.key} aria-label={label}
                      onPointerDown={(e) => startDrag(e, o, "move")}
                      onClick={(e) => { e.stopPropagation(); if (suppressClick.current || isPlan) return; onSelect(o.key); }}
                      className={clsx("group absolute flex touch-pan-y select-none flex-col overflow-hidden rounded-[7px] px-1.5 py-[3px] text-left text-xs leading-tight transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand",
                        isPlan ? "border-2 border-dashed" : o.kind === "planificable" || o.cancelled ? "border border-dashed" : "border border-solid",
                        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer", dragging && "shadow-lg ring-2 ring-brand")}
                      style={{
                        top, height: h, left: `calc(${(l.lane / l.lanes) * 100}% + 2px)`, width: `calc(${100 / l.lanes}% - 4px)`,
                        background: isPlan ? "#eef0ff" : o.cancelled ? "repeating-linear-gradient(135deg,#f5f5f7 0 6px,#fff 6px 12px)" : tint(color),
                        color: isPlan ? "#3730a3" : o.cancelled ? "#6b6f7b" : ink(color),
                        borderColor: isPlan ? "#6366f1" : o.cancelled ? "#d6d7dd" : mix(color, "#ffffff", 0.35),
                        boxShadow: conflict ? "0 0 0 2px #dc2626" : undefined, opacity: o.done ? 0.62 : 1,
                        zIndex: dragging ? 20 : o.cancelled ? 1 : isPlan ? 3 : 2,
                      }}>
                      <span className="flex min-w-0 items-center gap-1 font-semibold">
                        {conflict && <AlertTriangle size={12} className="flex-none text-red-600" aria-hidden />}
                        {isPlan && <Sparkles size={11} className="flex-none" aria-hidden />}
                        <span className={clsx("min-w-0 flex-1 truncate", (o.done || o.cancelled) && "line-through")}>{o.title}</span>
                        {o.kind === "recurrente" && !o.cancelled && (o.locked ? <Lock size={10} className="flex-none opacity-70" aria-hidden /> : <Repeat size={11} className="flex-none opacity-70" aria-hidden />)}
                      </span>
                      {h >= 34 && <span className="truncate opacity-85">{o.cancelled ? `Cancelada${o.cancelReason?.startsWith("Festivo") ? " (festivo)" : ""}` : isPlan ? `Propuesta · ${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)}` : `${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)}`}</span>}
                      {draggable && (
                        <span aria-hidden onPointerDown={(e) => startDrag(e, o, "resize")}
                          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100" style={{ background: "linear-gradient(transparent, rgba(0,0,0,.12))" }} />
                      )}
                    </button>
                  );
                })}
                {d === today && nowMin != null && nowMin >= sm && nowMin <= em && (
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
  );
}
