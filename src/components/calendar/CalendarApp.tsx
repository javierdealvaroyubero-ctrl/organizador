"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Plus, Sparkles } from "lucide-react";
import clsx from "clsx";
import { addDays, DOW_SHORT, formatMinutes, longDate, MONTHS, parseISO, startOfWeek, weekday, weekRangeLabel } from "@/lib/dates";
import { editOccurrenceAction, updateActivityAction } from "@/app/calendar-actions";
import { LoadDemoButton } from "../DemoButtons";
import { useHydrated } from "../useHydrated";
import { TimeGrid } from "./TimeGrid";
import { EventDialog, type Draft } from "./EventDialog";
import { AllDayPanel, OccurrencePanel, type SeriesInfo } from "./DetailPanel";
import { PlanPanel } from "./PlanPanel";
import { DaySummary } from "./DaySummary";
import type { GoalItem, GoalOption } from "../goals/types";
import { MonthView } from "./MonthView";
import { YearView, type Marker } from "./YearView";
import { Toast } from "./Toast";
import { useCalendarMutation } from "./useCalendarMutation";
import type { ActivityMeta, AllDayItem, BacklogItem, Cat, LinkedTask, Occurrence, Prefs, ProposalState, Selection, Subj } from "./types";

export type View = "dia" | "semana" | "mes" | "año";
const VIEWS: { id: View; label: string }[] = [{ id: "dia", label: "Día" }, { id: "semana", label: "Semana" }, { id: "mes", label: "Mes" }, { id: "año", label: "Año" }];

const without = <T,>(m: Record<string, T>, k: string) => Object.fromEntries(Object.entries(m).filter(([x]) => x !== k));

export const calHref = (view: View, date: string) => `/calendario?vista=${encodeURIComponent(view)}&fecha=${date}`;

function shiftMonth(iso: string, n: number) {
  const d = parseISO(iso.slice(0, 7) + "-01");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

type PendingMove = { o: Occurrence; date: string; startMin: number; durationMin: number };

export function CalendarApp(props: {
  view: View; anchor: string; today: string; prefs: Prefs; categories: Cat[]; subjects: Subj[];
  occurrences: Occurrence[]; allDay: AllDayItem[]; backlog: BacklogItem[]; tasks: LinkedTask[]; dayTasks: LinkedTask[];
  activityMeta: ActivityMeta[]; series: SeriesInfo[]; markers: Marker[];
  /** Objetivos del día (vista de día) y los que se pueden elegir para una actividad */
  dayGoals?: GoalItem[]; goalOptions?: GoalOption[];
}) {
  const { view, anchor, today, prefs, categories, subjects, allDay, backlog } = props;
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const ready = useHydrated();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [proposal, setProposal] = useState<ProposalState | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const closeToast = useCallback(() => setToast(null), [setToast]);
  const [moves, setMoves] = useState<Record<string, { date: string; startMin: number; durationMin: number }>>({});

  // Los movimientos se ven al instante; cuando llegan los datos nuevos del servidor se descartan.
  useEffect(() => { setMoves({}); }, [props.occurrences]);
  const occurrences = useMemo(
    () => props.occurrences.map((o) => (moves[o.key] ? { ...o, ...moves[o.key] } : o)),
    [props.occurrences, moves],
  );

  const monday = startOfWeek(anchor);
  const days = view === "dia" ? [anchor] : Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const prev = view === "dia" ? addDays(anchor, -1) : view === "semana" ? addDays(monday, -7) : view === "mes" ? shiftMonth(anchor, -1) : `${Number(anchor.slice(0, 4)) - 1}-01-01`;
  const next = view === "dia" ? addDays(anchor, 1) : view === "semana" ? addDays(monday, 7) : view === "mes" ? shiftMonth(anchor, 1) : `${Number(anchor.slice(0, 4)) + 1}-01-01`;
  const title = view === "dia" ? longDate(anchor) : view === "semana" ? weekRangeLabel(monday)
    : view === "mes" ? `${MONTHS[parseISO(anchor).getUTCMonth()].replace(/^./, (c) => c.toUpperCase())} ${anchor.slice(0, 4)}` : anchor.slice(0, 4);
  const unit = { dia: "Día", semana: "Semana", mes: "Mes", año: "Año" }[view];

  const timeView = view === "dia" || view === "semana";
  const visible = occurrences.filter((o) => days.includes(o.date));
  const pairs = timeView
    ? visible.flatMap((a) => a.conflictWith.filter((k) => k > a.key).map((k) => [a, visible.find((o) => o.key === k)] as const)).filter((p): p is readonly [Occurrence, Occurrence] => !!p[1])
    : [];

  const onMove = useCallback(async (o: Occurrence, date: string, startMin: number, durationMin: number) => {
    setMoves((m) => ({ ...m, [o.key]: { date, startMin, durationMin } }));
    if (o.source === "series") { setPendingMove({ o, date, startMin, durationMin }); return; }
    const r = await run(() => updateActivityAction(o.key, { date, startMin, durationMin }));
    if (!r?.ok) setMoves((m) => without(m, o.key));
  }, [run]);

  const confirmMove = async (scope: "one" | "future" | null) => {
    const pm = pendingMove!;
    setPendingMove(null);
    const revert = () => setMoves((m) => without(m, pm.o.key));
    if (!scope) { revert(); return; }
    const changes: Record<string, number | string> = {};
    if (pm.date !== pm.o.date) changes.date = pm.date;
    if (pm.startMin !== pm.o.startMin) changes.startMin = pm.startMin;
    if (pm.durationMin !== pm.o.durationMin) changes.durationMin = pm.durationMin;
    const r = await run(() => editOccurrenceAction({ seriesId: pm.o.seriesId!, originalDate: pm.o.originalDate, scope, changes }));
    if (!r?.ok) revert();
  };

  const onProposalMove = (itemId: string, date: string, startMin: number, durationMin: number) =>
    setProposal((p) => p && { ...p, placements: p.placements.map((x) => (x.itemId === itemId ? { ...x, date, startMin, durationMin } : x)) });

  const newDraft = (): Draft => ({ date: days.includes(today) ? today : view === "mes" || view === "año" ? (anchor.slice(0, 7) === today.slice(0, 7) ? today : anchor) : days[0], startMin: null });

  const selOcc = selection?.type === "occ" ? occurrences.find((o) => o.key === selection.key) : undefined;
  const selAll = selection?.type === "allday" ? allDay.find((a) => a.id === selection.id) : undefined;
  // Con un panel abierto, el aviso va dentro del panel (abajo) para no tapar sus botones
  const panel: "detail" | "plan" | null = selOcc || selAll ? "detail" : planOpen && timeView ? "plan" : null;
  const toastEl = <Toast toast={toast} onClose={closeToast} onUndo={undo} busy={busy} inline={!!panel} />;
  const isHoliday = (d: string) => allDay.some((a) => a.date <= d && a.endDate >= d && categories.find((c) => c.id === a.categoryId)?.key === "festivo");

  const grid = (
    <TimeGrid days={days} today={today} prefs={prefs} occurrences={occurrences} allDay={allDay.filter((a) => a.date <= days[days.length - 1] && a.endDate >= days[0])}
      categories={categories} subjects={subjects} proposal={proposal} dayHref={(d) => calHref("dia", d)}
      onCreate={(date, startMin) => setDraft({ date, startMin })} onSelect={(key) => setSelection({ type: "occ", key })}
      onSelectAllDay={(id) => setSelection({ type: "allday", id })} onMove={onMove} onProposalMove={onProposalMove} />
  );

  return (
    // En la vista de día en móvil la página crece y se desplaza entera (así lo último no queda tapado por la barra inferior)
    <div className={clsx("flex flex-1 flex-col gap-3 px-3 pt-4 pb-3 md:px-6", view === "dia" ? "lg:min-h-0" : "min-h-0")}>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <Link className="btn w-9 justify-center px-0" href={calHref(view, prev)} aria-label={`${unit} anterior`}><ChevronLeft size={18} /></Link>
          <Link className="btn" href={calHref(view, today)}>Hoy</Link>
          <Link className="btn w-9 justify-center px-0" href={calHref(view, next)} aria-label={`${unit} siguiente`}><ChevronRight size={18} /></Link>
        </div>
        <h1 className="min-w-0 text-lg font-semibold tracking-tight md:min-w-44 md:text-xl">{title}</h1>
        <nav className="inline-flex rounded-[10px] bg-[#efeff3] p-[3px]" aria-label="Vista">
          {VIEWS.map((v) => (
            <Link key={v.id} href={calHref(v.id, anchor)} aria-current={view === v.id ? "page" : undefined}
              className={clsx("flex h-[30px] items-center rounded-lg px-3 text-[13px] font-medium", view === v.id ? "bg-white shadow-sm" : "text-[#5b5f6b] hover:text-ink")}>{v.label}</Link>
          ))}
        </nav>
        <span className="hidden flex-1 md:block" />
        {timeView && (
          <button className={clsx("btn", (planOpen || proposal) && "border-indigo-300 bg-brand-soft")} onClick={() => setPlanOpen((o) => !o)} disabled={!ready}>
            <Sparkles size={15} aria-hidden />Planificar{backlog.length ? ` (${backlog.length})` : ""}
          </button>
        )}
        <button className="btn btn-primary" onClick={() => setDraft(newDraft())} disabled={!ready}><Plus size={16} aria-hidden />Nueva</button>
      </div>

      {pairs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 self-start rounded-2xl border border-red-200 bg-red-50 py-1 pr-1 pl-2.5 text-[12.5px] text-red-800" role="status">
          <AlertTriangle size={15} aria-hidden /><strong>{pairs.length === 1 ? "1 conflicto:" : `${pairs.length} conflictos:`}</strong>
          {pairs.map(([a, b]) => (
            <button key={a.key + b.key} onClick={() => setSelection({ type: "occ", key: a.key })} className="rounded px-1.5 py-0.5 underline">
              {a.title} y {b.title} ({DOW_SHORT[weekday(a.date)].toLowerCase()} {parseISO(a.date).getUTCDate()}, {formatMinutes(Math.max(a.startMin, b.startMin))})
            </button>
          ))}
        </div>
      )}

      {proposal && !planOpen && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-200 bg-brand-soft px-3 py-2 text-[13px] text-indigo-950" role="status">
          <Sparkles size={15} aria-hidden />
          <span className="flex-1">Propuesta sin guardar: {proposal.placements.length} actividades (borde discontinuo). {proposal.result.unplaced.length ? `${proposal.result.unplaced.length} no caben.` : ""}</span>
          <button className="btn h-8" onClick={() => setPlanOpen(true)}>Ver detalles</button>
          <button className="btn h-8" onClick={() => setProposal(null)}>Descartar</button>
        </div>
      )}

      {timeView && props.occurrences.length === 0 && allDay.length === 0 && !proposal && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm text-indigo-900">
          <span className="flex-1">Nada programado. Pulsa un hueco del calendario para crear una actividad, o carga los datos de demostración para ver cómo queda.</span>
          <LoadDemoButton />
        </div>
      )}

      {view === "semana" && grid}
      {view === "dia" && (
        <div className="flex flex-1 flex-col gap-3 lg:min-h-0">
          <nav className="flex gap-1 overflow-x-auto" aria-label="Días de la semana">
            {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (
              <Link key={d} href={calHref("dia", d)} aria-current={d === anchor ? "date" : undefined}
                className={clsx("flex min-w-12 flex-1 flex-col items-center rounded-xl border py-1 text-[12px]", d === anchor ? "border-brand bg-brand text-white" : "border-line bg-white", d === today && d !== anchor && "border-indigo-300 text-indigo-700")}>
                <span className="font-semibold uppercase">{DOW_SHORT[weekday(d)]}</span><span className="text-[15px] font-semibold">{parseISO(d).getUTCDate()}</span>
              </Link>
            ))}
          </nav>
          <div className="grid flex-1 gap-3 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex h-[65dvh] min-h-[420px] flex-col lg:h-auto lg:min-h-[480px]">{grid}</div>
            <div className="lg:min-h-0 lg:overflow-auto"><DaySummary date={anchor} occurrences={occurrences.filter((o) => o.date === anchor)} tasks={props.dayTasks} categories={categories} subjects={subjects}
              isHoliday={isHoliday(anchor)} run={run} busy={busy} onOpen={(key) => setSelection({ type: "occ", key })} goals={props.dayGoals ?? []} /></div>
          </div>
        </div>
      )}
      {view === "mes" && <MonthView month={anchor} today={today} occurrences={occurrences} allDay={allDay} categories={categories} subjects={subjects} dayHref={(d) => calHref("dia", d)} />}
      {view === "año" && <YearView year={Number(anchor.slice(0, 4))} today={today} markers={props.markers} dayHref={(d) => calHref("dia", d)} monthHref={(d) => calHref("mes", d)} />}

      {draft && <EventDialog draft={draft} categories={categories} subjects={subjects} occurrences={occurrences} prefs={prefs} run={run} onClose={() => setDraft(null)} />}
      {selOcc && (
        <OccurrencePanel key={JSON.stringify([selOcc.key, selOcc.date, selOcc.startMin, selOcc.durationMin, selOcc.title, selOcc.categoryId, selOcc.subjectId, selOcc.done, selOcc.cancelled, props.series.find((s) => s.id === selOcc.seriesId), props.activityMeta.find((m) => m.id === selOcc.key)])}
          occ={selOcc} all={occurrences} categories={categories} subjects={subjects} prefs={prefs}
          meta={props.activityMeta.find((m) => m.id === selOcc.key)} series={props.series.find((s) => s.id === selOcc.seriesId)}
          tasks={props.tasks.filter((t) => t.activityId === selOcc.key)} goals={props.goalOptions} run={run} busy={busy} onClose={() => setSelection(null)}
          onRekey={(key) => setSelection({ type: "occ", key })} footer={toast ? toastEl : undefined} />
      )}
      {selAll && <AllDayPanel key={JSON.stringify(selAll)} item={selAll} categories={categories} run={run} busy={busy} onClose={() => setSelection(null)} footer={toast ? toastEl : undefined} />}
      {planOpen && timeView && (
        <PlanPanel monday={monday} backlog={backlog} categories={categories} proposal={proposal} setProposal={setProposal} run={run} busy={busy}
          onClose={() => setPlanOpen(false)} onAdd={() => setDraft({ date: days.includes(today) ? today : days[0], startMin: null, mode: "planificable" })}
          footer={toast && panel === "plan" ? toastEl : undefined} />
      )}
      {pendingMove && <ScopeDialog move={pendingMove} onChoose={confirmMove} />}
      {!panel && toastEl}
    </div>
  );
}

/** Al arrastrar una actividad que se repite: ¿solo este día o también los siguientes? */
function ScopeDialog({ move, onChoose }: { move: PendingMove; onChoose: (s: "one" | "future" | null) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onChoose(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onChoose]);
  const sameWeekday = weekday(move.date) === weekday(move.o.date);
  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/30" aria-hidden />
      <div role="dialog" aria-modal="true" aria-labelledby="scope-title" className="fixed top-1/2 left-1/2 z-[61] flex w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-2xl bg-white p-5 shadow-2xl">
        <h2 id="scope-title" className="text-[16px] font-semibold">«{move.o.title}» se repite</h2>
        <p className="text-sm text-muted">Nuevo horario: {longDate(move.date).toLowerCase()}, {formatMinutes(move.startMin)}–{formatMinutes(move.startMin + move.durationMin)}. ¿A qué días se aplica?</p>
        <button className="btn btn-primary h-11 justify-center" onClick={() => onChoose("one")}>Solo este día</button>
        <button className="btn h-11 justify-center" onClick={() => onChoose("future")}>Este y los siguientes{sameWeekday ? "" : ` (pasa a los ${["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"][weekday(move.date)]})`}</button>
        <button className="btn justify-center border-transparent" onClick={() => onChoose(null)}>Cancelar</button>
      </div>
    </>
  );
}
