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
/** Con el dedo: mantener pulsado este tiempo levanta la actividad (si antes se mueve, es scroll). */
const HOLD_MS = 400;
const HOLD_SLOP = 8;

type Drag = {
  id: string; kind: "occ" | "plan"; mode: "move" | "resize";
  date: string; startMin: number; durationMin: number;
  origDate: string; origStart: number; origDur: number; x0: number; y0: number; sy0: number; moved: boolean; touch: boolean;
};

/**
 * Rejilla horaria (vista de día y de semana).
 * - Pulsar un hueco vacío: crear una actividad a esa hora.
 * - Con ratón o lápiz: arrastrar para mover, tirar del borde inferior para cambiar la duración.
 * - Con el dedo: tocar abre el panel; mantener pulsado (0,4 s) levanta la actividad y luego se arrastra.
 *   Mantener pulsada la barrita inferior cambia la duración. Deslizar sin mantener hace scroll, así no se mueve nada sin querer.
 * - Cerca de los bordes, la rejilla se desplaza sola mientras se arrastra.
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
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const raf = useRef(0);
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

  const dragKey = drag ? (drag.kind === "plan" ? `plan:${drag.id}` : drag.id) : null;
  const dragSrc = dragKey ? (drag!.kind === "plan" ? planBlocks : occurrences).find((o) => o.key === dragKey) : undefined;
  const ghost: Occurrence | null = drag?.moved && dragSrc
    ? { ...dragSrc, key: `ghost:${dragSrc.key}`, date: drag.date, startMin: drag.startMin, durationMin: drag.durationMin, conflictWith: [] }
    : null;

  const begin = (o: Occurrence, mode: Drag["mode"], x: number, y: number, touch: boolean): Drag | null => {
    const isPlan = o.key.startsWith("plan:");
    if (!isPlan && (o.locked || o.cancelled)) return null;
    return {
      id: isPlan ? o.key.slice(5) : o.key, kind: isPlan ? "plan" : "occ", mode,
      date: o.date, startMin: o.startMin, durationMin: o.durationMin,
      origDate: o.date, origStart: o.startMin, origDur: o.durationMin, x0: x, y0: y, sy0: scrollRef.current?.scrollTop ?? 0, moved: false, touch,
    };
  };

  /** Recalcula la posición con el puntero en (x, y). Tiene en cuenta lo que se ha desplazado la rejilla desde el inicio. */
  const update = (x: number, y: number) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = x - d.x0, dy = y - d.y0 + ((scrollRef.current?.scrollTop ?? 0) - d.sy0);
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
        if (x >= r.left && x < r.right) date = days[i];
      });
      const startMin = Math.max(sm, Math.min(d.origStart + dMin, em - d.origDur));
      next = { ...d, moved: true, date, startMin };
    }
    if (next.date === d.date && next.startMin === d.startMin && next.durationMin === d.durationMin && d.moved) return;
    dragRef.current = next;
    setDrag(next);
  };

  /** Termina el arrastre. Sin `commit` (gesto cancelado por el sistema) todo vuelve a su sitio. */
  const finish = (commit: boolean) => {
    const d = dragRef.current;
    dragRef.current = null;
    lastPt.current = null;
    cancelAnimationFrame(raf.current);
    setDrag(null);
    if (!d || !commit) return;
    if (!d.moved) {
      // Mantener pulsado y soltar sin mover: como un toque, abre el panel
      if (d.touch && d.kind === "occ") onSelect(d.id);
      return;
    }
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    if (d.date === d.origDate && d.startMin === d.origStart && d.durationMin === d.origDur) return;
    if (d.kind === "plan") onProposalMove(d.id, d.date, d.startMin, d.durationMin);
    else {
      const o = occurrences.find((x) => x.key === d.id);
      if (o) onMove(o, d.date, d.startMin, d.durationMin);
    }
  };

  // Funciones del render actual para los gestores nativos (se registran una sola vez).
  type Api = { begin: typeof begin; update: typeof update; finish: typeof finish; find: (key: string) => Occurrence | undefined };
  const api = useRef<Api>(null as unknown as Api);
  api.current = { begin, update, finish, find: (key) => (key.startsWith("plan:") ? planBlocks : occurrences).find((o) => o.key === key) };

  /** Desplaza la rejilla sola cuando el puntero está cerca de un borde mientras se arrastra. */
  const autoScroll = () => {
    cancelAnimationFrame(raf.current);
    const step = () => {
      const el = scrollRef.current, pt = lastPt.current, d = dragRef.current;
      if (!el || !pt || !d) return;
      if (!d.moved) { raf.current = requestAnimationFrame(step); return; } // recién levantada: aún no
      const r = el.getBoundingClientRect();
      const head = headRef.current?.getBoundingClientRect();
      const top = Math.max(r.top, head && head.height ? head.bottom : r.top);
      const speed = (dist: number, zone: number) => Math.ceil(((zone - dist) / zone) * 12);
      const zy = 36, zx = 24;
      let vy = 0, vx = 0;
      if (pt.y < top + zy) vy = -speed(Math.max(0, pt.y - top), zy);
      else if (pt.y > r.bottom - zy) vy = speed(Math.max(0, r.bottom - pt.y), zy);
      if (d.mode === "move") {
        if (pt.x < r.left + 56 + zx) vx = -speed(Math.max(0, pt.x - r.left - 56), zx);
        else if (pt.x > r.right - zx) vx = speed(Math.max(0, r.right - pt.x), zx);
      }
      if (vx || vy) {
        const before = [el.scrollLeft, el.scrollTop];
        el.scrollBy(vx, vy);
        if (el.scrollLeft !== before[0] || el.scrollTop !== before[1]) api.current.update(pt.x, pt.y);
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  // Ratón y lápiz (el dedo va por los eventos táctiles de abajo).
  const startDrag = (e: React.PointerEvent, o: Occurrence, mode: Drag["mode"]) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    const d = begin(o, mode, e.clientX, e.clientY, false);
    if (!d) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = d;
    lastPt.current = { x: e.clientX, y: e.clientY };
    autoScroll();
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || !dragRef.current) return;
    lastPt.current = { x: e.clientX, y: e.clientY };
    update(e.clientX, e.clientY);
  };
  const endDrag = (e: React.PointerEvent, commit: boolean) => {
    if (e.pointerType === "touch" || !dragRef.current) return;
    finish(commit);
  };

  // Dedo: mantener pulsado para levantar la actividad. Gestores nativos porque React no deja cancelar el scroll (touchmove pasivo).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let hold: { timer: number; x: number; y: number } | null = null;
    const clearHold = () => { if (hold) clearTimeout(hold.timer); hold = null; };
    const onStart = (e: TouchEvent) => {
      clearHold();
      // Si la rejilla aún se desliza por inercia, el navegador no deja parar el scroll: ese toque solo la frena.
      if (e.touches.length !== 1 || dragRef.current || !e.cancelable) return;
      const target = e.target as Element;
      const block = target.closest<HTMLElement>("[data-draggable]");
      if (!block?.dataset.key) return;
      const key = block.dataset.key;
      const mode: Drag["mode"] = target.closest("[data-resize]") ? "resize" : "move";
      const { clientX: x, clientY: y } = e.touches[0];
      hold = {
        x, y, timer: window.setTimeout(() => {
          hold = null;
          const o = api.current.find(key);
          const d = o && api.current.begin(o, mode, x, y, true);
          if (!d) return;
          dragRef.current = d;
          lastPt.current = { x, y };
          setDrag(d);
          navigator.vibrate?.(12);
          autoScroll();
        }, HOLD_MS),
      };
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (hold) {
        if (Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > HOLD_SLOP) clearHold(); // es scroll
        return;
      }
      if (!dragRef.current?.touch) return;
      if (e.cancelable) e.preventDefault(); // mientras se arrastra, la página no se mueve
      lastPt.current = { x: t.clientX, y: t.clientY };
      api.current.update(t.clientX, t.clientY);
    };
    const onEnd = (e: TouchEvent) => {
      clearHold();
      if (!dragRef.current?.touch) return;
      if (e.cancelable) e.preventDefault(); // sin «clic» al soltar
      api.current.finish(true);
    };
    const onCancel = () => {
      clearHold();
      if (dragRef.current?.touch) api.current.finish(false);
    };
    const onMenu = (e: Event) => { if (hold || dragRef.current?.touch) e.preventDefault(); };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: false });
    el.addEventListener("touchcancel", onCancel);
    el.addEventListener("contextmenu", onMenu);
    return () => {
      clearHold();
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
      el.removeEventListener("contextmenu", onMenu);
    };
  }, []); // usa api.current y refs: se registra una sola vez

  const clickSlot = (e: React.MouseEvent<HTMLDivElement>, date: string) => {
    if (e.target !== e.currentTarget) return;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const m = sm + Math.floor(((y / pxh) * 60) / slotMinutes) * slotMinutes;
    onCreate(date, Math.min(m, em - slotMinutes));
  };

  const catColor = (id: string) => categories.find((c) => c.id === id)?.color ?? "#64748B";

  return (
    <div ref={scrollRef} className="min-h-[360px] flex-1 overflow-auto rounded-2xl border border-line bg-white" data-testid="time-grid">
      <div className={single ? "" : "min-w-[700px]"}>
        <div ref={headRef} className={clsx("sticky top-0 z-10 border-b border-line bg-white", single && !allDay.length && "hidden")}>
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

        <div className="grid" style={{ gridTemplateColumns: cols }} onPointerMove={moveDrag} onPointerUp={(e) => endDrag(e, true)} onPointerCancel={(e) => endDrag(e, false)}>
          <div className="sticky left-0 z-[6] bg-white" style={{ height: gridH }}>
            {hours.map((h) => (
              <span key={h} className="absolute right-2 left-0 -translate-y-1/2 text-right text-[11px] text-[#6b6f7b]" style={{ top: Math.max(((h * 60 - sm) / 60) * pxh, 7) }}>{formatMinutes(h * 60)}</span>
            ))}
          </div>
          {days.map((d, di) => {
            // Mientras se arrastra, la actividad original sigue en su sitio (atenuada) y una copia sigue al puntero.
            // Así el elemento que se tocó no desaparece: si desapareciera, el navegador perdería el gesto del dedo.
            let list = [...occurrences.filter((o) => !replaced.has(o.key)), ...planBlocks].filter((o) => o.date === d);
            if (ghost && ghost.date === d) list = [...list, ghost];
            const lanes = layoutLanes(ghost ? list.filter((o) => o.key !== dragKey) : list);
            return (
              <div key={d} ref={(el) => { colRefs.current[di] = el; }} data-testid={`day-${d}`} onClick={(e) => clickSlot(e, d)}
                className="relative cursor-cell border-l border-[#ececf0]"
                style={{ height: gridH, backgroundImage: "linear-gradient(to bottom, #e6e6eb 1px, transparent 1px), linear-gradient(to bottom, #f4f4f6 1px, transparent 1px)", backgroundSize: `100% ${pxh}px, 100% ${(pxh * slotMinutes) / 60}px` }}>
                {list.map((o) => {
                  const st = Math.max(o.startMin, sm), en = Math.min(o.startMin + o.durationMin, em);
                  if (en <= st) return null;
                  const top = ((st - sm) / 60) * pxh, h = Math.max(((en - st) / 60) * pxh - 2, 18);
                  const isGhost = o.key.startsWith("ghost:");
                  const isPlan = (isGhost ? o.key.slice(6) : o.key).startsWith("plan:");
                  const placeholder = !!ghost && o.key === dragKey;
                  const l = placeholder ? { lane: 0, lanes: 1 } : lanes.get(o.key) ?? { lane: 0, lanes: 1 };
                  const color = colorFor(o, categories, subjects);
                  const conflict = !isPlan && !isGhost && o.conflictWith.length > 0;
                  const dragging = isGhost || (!ghost && !!drag?.touch && o.key === dragKey);
                  const draggable = !isGhost && (isPlan || (!o.locked && !o.cancelled));
                  const label = isPlan
                    ? `Propuesta: ${o.title}, ${formatMinutes(o.startMin)} a ${formatMinutes(o.startMin + o.durationMin)}`
                    : `${o.title}, ${formatMinutes(o.startMin)} a ${formatMinutes(o.startMin + o.durationMin)}, ${KIND_LABEL[o.kind]}${o.done ? ", completada" : ""}${conflict ? ", con conflicto" : ""}${o.cancelled ? ", cancelada" : ""}`;
                  return (
                    <button key={o.key} type="button" data-key={isGhost ? undefined : o.key} data-draggable={draggable ? "" : undefined}
                      aria-label={isGhost ? undefined : label} aria-hidden={isGhost || undefined} tabIndex={isGhost ? -1 : undefined}
                      onPointerDown={(e) => startDrag(e, o, "move")}
                      onClick={(e) => { e.stopPropagation(); if (suppressClick.current || isPlan) return; onSelect(o.key); }}
                      className={clsx("group absolute flex touch-manipulation select-none flex-col [-webkit-touch-callout:none] overflow-hidden rounded-[7px] px-1.5 py-[3px] text-left text-xs leading-tight transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand",
                        isPlan ? "border-2 border-dashed" : o.kind === "planificable" || o.cancelled ? "border border-dashed" : "border border-solid",
                        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer", dragging && "shadow-lg ring-2 ring-brand", dragging && drag?.touch && "scale-[1.02]",
                        isGhost && "pointer-events-none")}
                      style={{
                        top, height: h, left: `calc(${(l.lane / l.lanes) * 100}% + 2px)`, width: `calc(${100 / l.lanes}% - 4px)`,
                        background: isPlan ? "#eef0ff" : o.cancelled ? "repeating-linear-gradient(135deg,#f5f5f7 0 6px,#fff 6px 12px)" : tint(color),
                        color: isPlan ? "#3730a3" : o.cancelled ? "#6b6f7b" : ink(color),
                        borderColor: isPlan ? "#6366f1" : o.cancelled ? "#d6d7dd" : mix(color, "#ffffff", 0.35),
                        boxShadow: conflict ? "0 0 0 2px #dc2626" : undefined, opacity: placeholder ? 0.35 : o.done ? 0.62 : 1,
                        zIndex: dragging ? 20 : o.cancelled || placeholder ? 1 : isPlan ? 3 : 2,
                      }}>
                      <span className="flex min-w-0 items-center gap-1 font-semibold">
                        {conflict && <AlertTriangle size={12} className="flex-none text-red-600" aria-hidden />}
                        {isPlan && <Sparkles size={11} className="flex-none" aria-hidden />}
                        <span className={clsx("min-w-0 flex-1 truncate", (o.done || o.cancelled) && "line-through")}>{o.title}</span>
                        {o.kind === "recurrente" && !o.cancelled && (o.locked ? <Lock size={10} className="flex-none opacity-70" aria-hidden /> : <Repeat size={11} className="flex-none opacity-70" aria-hidden />)}
                      </span>
                      {h >= 34 && <span className="truncate opacity-85">{o.cancelled ? `Cancelada${o.cancelReason?.startsWith("Festivo") ? " (festivo)" : ""}` : isPlan ? `Propuesta · ${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)}` : `${formatMinutes(o.startMin)}–${formatMinutes(o.startMin + o.durationMin)}`}</span>}
                      {draggable && (
                        <span aria-hidden data-resize onPointerDown={(e) => startDrag(e, o, "resize")}
                          className="absolute inset-x-0 bottom-0 flex h-2 cursor-ns-resize items-end justify-center opacity-0 group-hover:opacity-100 pointer-coarse:h-3.5 pointer-coarse:opacity-100"
                          style={{ background: "linear-gradient(transparent, rgba(0,0,0,.12))" }}>
                          {h >= 30 && <span className="mb-[3px] hidden h-[3px] w-6 rounded-full bg-current opacity-40 pointer-coarse:block" />}
                        </span>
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
