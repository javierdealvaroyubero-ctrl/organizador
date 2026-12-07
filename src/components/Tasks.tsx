"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import clsx from "clsx";
import { addTask, deleteTaskAction, toggleTask, updateTaskAction } from "@/app/actions";
import { addDays, DOW_SHORT, MONTHS, parseISO, todayISO, weekday } from "@/lib/dates";
import type { CalResult } from "@/server/calendar";
import { ConfirmButton } from "./Panel";
import { Toast } from "./calendar/Toast";
import { useCalendarMutation } from "./calendar/useCalendarMutation";
import { useHydrated } from "./useHydrated";
import { useSettle } from "./useSettle";

type Task = { id: string; title: string; priority: "alta" | "media" | "baja"; done: boolean; dueDate?: string | null };

const PRIO: Record<Task["priority"], [string, string, string]> = {
  alta: ["Alta", "bg-red-100", "text-red-800"],
  media: ["Media", "bg-amber-100", "text-amber-800"],
  baja: ["Baja", "bg-gray-200", "text-gray-700"],
};

export function CheckBox({ checked, onClick, label }: { checked: boolean; onClick: () => void; label: string }) {
  const ready = useHydrated();
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} onClick={onClick} disabled={!ready}
      className={clsx("flex size-[22px] flex-none items-center justify-center rounded-[7px] border-[1.5px] text-white transition-colors",
        checked ? "border-brand bg-brand" : "border-[#b9bcc6] bg-white hover:border-indigo-400")}>
      {checked && <Check size={14} strokeWidth={3} aria-hidden />}
    </button>
  );
}

export function QuickAddTask({ activityId, goalId, subjectId, dueDate, label = "Nueva tarea", placeholder = "Añadir una tarea rápida y pulsar Intro" }: {
  activityId?: string; goalId?: string; subjectId?: string; dueDate?: string; label?: string; placeholder?: string;
} = {}) {
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const ready = useHydrated();
  const settle = useSettle();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      const r = await addTask({ title, activityId, goalId, subjectId, dueDate });
      if (r.ok) { setTitle(""); setMsg({ ok: true, text: r.message ?? "Hecho." }); settle(); }
      else setMsg({ ok: false, text: r.error });
    } catch { setMsg({ ok: false, text: "No se ha podido guardar. Revisa la conexión e inténtalo de nuevo." }); }
    finally { setPending(false); }
  };
  return (
    <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-1">
      <div className="flex gap-2">
        <input className="input" placeholder={placeholder} value={title} onChange={(e) => setTitle(e.target.value)} aria-label={label} />
        <button className="btn btn-primary h-10" disabled={pending || !ready}>{pending ? "Añadiendo…" : "Añadir"}</button>
      </div>
      <p role="status" className={clsx("min-h-4 text-xs", msg?.ok ? "text-emerald-700" : "text-red-700")}>{msg?.text}</p>
    </form>
  );
}

/** Lista de tareas: completar, y al pulsar una, cambiarle el día o la prioridad, o borrarla (con confirmación y «Deshacer»). */
export function TaskList({ tasks, today, empty = "Sin tareas. Añade una arriba." }: { tasks: Task[]; today?: string; empty?: string }) {
  const [items, setItems] = useState(tasks);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const settle = useSettle();
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  useEffect(() => { setItems(tasks); }, [tasks]);
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  const toggle = async (t: Task) => {
    setItems((s) => s.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x))); // se ve al instante
    try {
      const r = await toggleTask(t.id, !t.done);
      if (!r.ok) throw new Error(r.error);
      setError(null);
    } catch (e) {
      setItems((s) => s.map((x) => (x.id === t.id ? { ...x, done: t.done } : x))); // se deshace si falla
      setError(e instanceof Error && e.message ? e.message : "No se ha podido guardar.");
    }
    settle();
  };
  const day = today ?? todayISO();
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((t) => {
        const late = !t.done && !!t.dueDate && t.dueDate < day;
        return (
          <div key={t.id} className="flex flex-col gap-2">
            <div className="flex items-center gap-2.5">
              <CheckBox checked={t.done} label={t.done ? `Marcar «${t.title}» como pendiente` : `Completar «${t.title}»`} onClick={() => toggle(t)} />
              <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}
                title="Cambiar día, prioridad o eliminar">
                <span className={clsx("block text-sm", t.done && "text-muted line-through")}>{t.title}</span>
                {t.dueDate && t.dueDate !== day && (
                  <span className={clsx("text-xs", late ? "font-medium text-red-700" : "text-muted")}>{late ? "Atrasada · " : ""}{shortDate(t.dueDate)}</span>
                )}
              </button>
              <span className={clsx("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", PRIO[t.priority][1], PRIO[t.priority][2])}>{PRIO[t.priority][0]}</span>
            </div>
            {open === t.id && <TaskTools task={t} today={day} busy={busy} run={run} onDone={() => setOpen(null)} />}
          </div>
        );
      })}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </div>
  );
}

function TaskTools({ task, today, busy, run, onDone }: {
  task: Task; today: string; busy: boolean; run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>; onDone: () => void;
}) {
  const move = async (dueDate: string) => { const r = await run(() => updateTaskAction(task.id, { dueDate })); if (r?.ok) onDone(); };
  const nextMonday = addDays(today, 7 - weekday(today));
  return (
    <div className="ml-8 flex flex-col gap-2 rounded-xl bg-[#f6f6f9] p-2.5" data-testid="task-tools">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">Pasar a:</span>
        <button className="btn h-8" disabled={busy || task.dueDate === today} onClick={() => move(today)}>Hoy</button>
        <button className="btn h-8" disabled={busy} onClick={() => move(addDays(today, 1))}>Mañana</button>
        <button className="btn h-8" disabled={busy} onClick={() => move(nextMonday)}>Próximo lunes</button>
        <input type="date" className="input h-8 w-auto" aria-label={`Otra fecha para «${task.title}»`} defaultValue={task.dueDate ?? ""}
          onChange={(e) => e.target.value && move(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="flex items-center gap-1.5 text-xs text-muted">Prioridad
          <select className="input h-8 w-auto" value={task.priority} disabled={busy}
            onChange={(e) => run(() => updateTaskAction(task.id, { priority: e.target.value as Task["priority"] }))}>
            <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
          </select>
        </label>
        <span className="flex-1" />
        <ConfirmButton small confirm={`¿Eliminar «${task.title}»?`} disabled={busy} onConfirm={() => run(() => deleteTaskAction(task.id))}>Eliminar</ConfirmButton>
      </div>
    </div>
  );
}

function shortDate(iso: string) {
  const d = parseISO(iso);
  return `${DOW_SHORT[weekday(iso)].toLowerCase()} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
}
