"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import clsx from "clsx";
import { addTask, toggleTask } from "@/app/actions";
import { useHydrated } from "./useHydrated";
import { useSettle } from "./useSettle";

type Task = { id: string; title: string; priority: "alta" | "media" | "baja"; done: boolean };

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

export function QuickAddTask({ activityId, dueDate, label = "Nueva tarea", placeholder = "Añadir una tarea rápida y pulsar Intro" }: {
  activityId?: string; dueDate?: string; label?: string; placeholder?: string;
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
      const r = await addTask({ title, activityId, dueDate });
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

export function TaskList({ tasks }: { tasks: Task[] }) {
  const [items, setItems] = useState(tasks);
  const [error, setError] = useState<string | null>(null);
  const settle = useSettle();
  useEffect(() => setItems(tasks), [tasks]);
  if (!items.length) return <p className="text-sm text-muted">Sin tareas. Añade una arriba.</p>;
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
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((t) => (
        <div key={t.id} className="flex items-center gap-2.5">
          <CheckBox checked={t.done} label={t.done ? `Marcar «${t.title}» como pendiente` : `Completar «${t.title}»`} onClick={() => toggle(t)} />
          <span className={clsx("min-w-0 flex-1 text-sm", t.done && "text-muted line-through")}>{t.title}</span>
          <span className={clsx("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", PRIO[t.priority][1], PRIO[t.priority][2])}>{PRIO[t.priority][0]}</span>
        </div>
      ))}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
