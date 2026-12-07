"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarPlus, Pencil, Plus } from "lucide-react";
import clsx from "clsx";
import { DOW_SHORT, formatMinutes, longDate } from "@/lib/dates";
import { parseTime } from "@/lib/time";
import {
  addClassSlotAction, createExamAction, createTopicAction, deleteSubjectAction, deleteTopicAction, planExamStudyAction,
  setExamTopicsAction, updateSubjectAction, updateTopicAction,
} from "@/app/study-actions";
import { deleteActivityAction } from "@/app/calendar-actions";
import { ConfirmButton, fieldLabel } from "../Panel";
import { PageHeader } from "../PageHeader";
import { QuickAddTask, TaskList } from "../Tasks";
import { Toast } from "../calendar/Toast";
import { useCalendarMutation } from "../calendar/useCalendarMutation";
import { useHydrated } from "../useHydrated";
import { GoalRow } from "../goals/GoalRow";
import type { GoalItem } from "../goals/types";
import { daysUntil } from "./SubjectsHome";
import { MaterialTab, type MaterialRow } from "./MaterialTab";
import { AiTools, type Mistake } from "./AiTools";
import { StudyChat, type ChatSummary } from "./StudyChat";
import type { ChatView } from "@/server/study/chat";
import { TABS, KIND_LABEL, type Tab } from "@/lib/study-tabs";


type Topic = { id: string; name: string; notes: string | null; sortOrder: number };
type Exam = { id: string; title: string; date: string; startMin: number | null; durationMin: number; notes: string | null; done: boolean; topics: { id: string; name: string }[] };
type Item = { id: string; kind: string; title: string; score: string | null; createdAt: string; completedAt: string | null };
type Data = {
  subject: { id: string; name: string; color: string; teacher: string | null };
  topics: Topic[]; exams: Exam[]; materials: MaterialRow[]; items: Item[];
  tasks: { id: string; title: string; priority: "alta" | "media" | "baja"; done: boolean; dueDate: string | null }[];
  classes: { id: string; weekdays: number[]; startMin: number; durationMin: number; startsOn: string; endsOn: string | null }[];
  sessions: { key: string; title: string; date: string; startMin: number; durationMin: number }[];
  goals: GoalItem[];
};
export type Run = ReturnType<typeof useCalendarMutation>["run"];

export function SubjectApp({ tab, today, data, mistakes, chats, chat }: { tab: Tab; today: string; data: Data; mistakes: Mistake[]; chats: ChatSummary[]; chat: ChatView | null }) {
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const s = data.subject;
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const ready = useHydrated();
  const [f, setF] = useState({ name: s.name, teacher: s.teacher ?? "", color: s.color });
  const href = (t: Tab) => `/estudios/${s.id}?tab=${t}`;

  return (
    <>
      <PageHeader title={s.name} subtitle={s.teacher ? `Profesor/a: ${s.teacher}` : "Asignatura"}>
        <Link className="btn" href="/estudios"><ArrowLeft size={15} aria-hidden />Asignaturas</Link>
        <button className="btn px-2" onClick={() => setEditing(!editing)} aria-label="Editar asignatura"><Pencil size={15} /></button>
      </PageHeader>
      <div className="-mt-3 h-1.5 w-24 rounded-full" style={{ background: s.color }} />
      {editing && (
        <form className="card flex flex-col gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => updateSubjectAction(s.id, { name: f.name, teacher: f.teacher || null, color: f.color })); if (r?.ok) setEditing(false); }}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={fieldLabel}>Nombre<input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label className={fieldLabel}>Profesor o profesora<input className="input" value={f.teacher} onChange={(e) => setF({ ...f, teacher: e.target.value })} /></label>
            <label className={fieldLabel}>Color<input type="color" className="input p-1" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || !ready}>Guardar</button>
            <span className="flex-1" />
            <ConfirmButton disabled={busy} confirm={`¿Eliminar «${s.name}» con sus temas, material e historial de estudio? No se puede deshacer. Sus actividades del calendario se conservan.`}
              onConfirm={async () => { const r = await run(() => deleteSubjectAction(s.id)); if (r?.ok) router.push("/estudios"); }}>Eliminar asignatura</ConfirmButton>
          </div>
        </form>
      )}
      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-line" aria-label="Secciones de la asignatura">
        {TABS.map((t) => (
          <Link key={t.id} href={href(t.id)} aria-current={t.id === tab ? "page" : undefined}
            className={clsx("whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium", t.id === tab ? "bg-brand text-white" : "text-[#3b3e47] hover:bg-[#f4f4f7]")}>{t.label}</Link>
        ))}
      </nav>
      {tab === "resumen" && <Overview data={data} today={today} run={run} busy={busy} />}
      {tab === "temas" && <Topics data={data} run={run} busy={busy} />}
      {tab === "examenes" && <Exams data={data} today={today} run={run} busy={busy} />}
      {tab === "material" && <MaterialTab subjectId={s.id} topics={data.topics} materials={data.materials} run={run} busy={busy} />}
      {tab === "ia" && <AiTools subjectId={s.id} topics={data.topics} materials={data.materials} mistakes={mistakes} />}
      {tab === "chat" && <StudyChat subjectId={s.id} chats={chats} chat={chat} hasMaterial={data.materials.some((m) => m.textStatus === "listo")} />}
      {tab === "historial" && <History data={data} />}
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </>
  );
}

const card = "card flex flex-col gap-3";
const h2 = "text-[15px] font-semibold";

function Overview({ data, today, run, busy }: { data: Data; today: string; run: Run; busy: boolean }) {
  const ready = useHydrated();
  const [slot, setSlot] = useState<{ weekdays: number[]; start: string; duration: number; startsOn: string; endsOn: string } | null>(null);
  const next = data.exams.filter((e) => e.date >= today);
  const weekMin = data.sessions.filter((x) => x.date >= today.slice(0, 8) + "01").reduce((a, x) => a + x.durationMin, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card} aria-labelledby="h-horario">
        <h2 id="h-horario" className={h2}>Horario de clases</h2>
        {data.classes.length ? data.classes.map((c) => (
          <div key={c.id} className="flex items-center gap-2 text-sm">
            <span className="font-medium">{c.weekdays.map((d) => DOW_SHORT[d]).join(", ")}</span>
            <span className="text-muted">{formatMinutes(c.startMin)}–{formatMinutes(c.startMin + c.durationMin)}</span>
            <span className="text-xs text-muted">desde {c.startsOn}{c.endsOn ? ` hasta ${c.endsOn}` : ""}</span>
          </div>
        )) : <p className="text-sm text-muted">Sin clases en el horario.</p>}
        {!slot ? (
          <button className="btn self-start" onClick={() => setSlot({ weekdays: [], start: "08:30", duration: 60, startsOn: today, endsOn: "" })}><Plus size={15} aria-hidden />Añadir clase al horario</button>
        ) : (
          <form className="flex flex-col gap-2 rounded-xl bg-[#f6f6f9] p-3" onSubmit={async (e) => {
            e.preventDefault();
            const startMin = parseTime(slot.start, 0, 27 * 60);
            if (startMin == null) return;
            const r = await run(() => addClassSlotAction(data.subject.id, { weekdays: slot.weekdays, startMin, durationMin: slot.duration, startsOn: slot.startsOn, endsOn: slot.endsOn || null }));
            if (r?.ok) setSlot(null);
          }}>
            <div className="flex gap-1" role="group" aria-label="Días de clase">
              {DOW_SHORT.map((d, i) => (
                <button key={d} type="button" aria-pressed={slot.weekdays.includes(i)} aria-label={d}
                  onClick={() => setSlot({ ...slot, weekdays: slot.weekdays.includes(i) ? slot.weekdays.filter((x) => x !== i) : [...slot.weekdays, i].sort() })}
                  className={clsx("flex h-8 flex-1 items-center justify-center rounded-lg border text-[12.5px] font-semibold", slot.weekdays.includes(i) ? "border-brand bg-brand text-white" : "border-line bg-white")}>{d.slice(0, 2)}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={fieldLabel}>Hora<input type="time" className="input" value={slot.start} onChange={(e) => setSlot({ ...slot, start: e.target.value })} /></label>
              <label className={fieldLabel}>Duración (min)<input type="number" min={15} max={240} step={5} className="input" value={slot.duration} onChange={(e) => setSlot({ ...slot, duration: Number(e.target.value) })} /></label>
              <label className={fieldLabel}>Desde<input type="date" className="input" value={slot.startsOn} onChange={(e) => setSlot({ ...slot, startsOn: e.target.value })} /></label>
              <label className={fieldLabel}>Hasta (opcional)<input type="date" className="input" value={slot.endsOn} onChange={(e) => setSlot({ ...slot, endsOn: e.target.value })} /></label>
            </div>
            <div className="flex gap-2"><button className="btn btn-primary" disabled={busy || !ready}>Añadir</button><button type="button" className="btn" onClick={() => setSlot(null)}>Cancelar</button></div>
          </form>
        )}
      </section>
      <section className={card} aria-labelledby="h-prox">
        <h2 id="h-prox" className={h2}>Próximos exámenes</h2>
        {next.length ? next.map((e) => (
          <Link key={e.id} href={`?tab=examenes`} className="rounded-xl bg-[#f6f6f9] px-3 py-2 text-sm">
            <span className="font-medium">{e.title}</span> <span className="text-red-700">· {daysUntil(e.date, today)}</span>
            <span className="block text-xs text-muted">{longDate(e.date)}{e.topics.length ? ` · ${e.topics.map((t) => t.name).join(", ")}` : ""}</span>
          </Link>
        )) : <p className="text-sm text-muted">Ninguno. Añádelos en «Exámenes».</p>}
        <p className="text-xs text-muted">Estudio completado este mes: {(weekMin / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })} h.</p>
      </section>
      <section className={card} aria-labelledby="h-tareas-asig">
        <h2 id="h-tareas-asig" className={h2}>Tareas y deberes</h2>
        <TaskList tasks={data.tasks} today={today} empty="Sin tareas de esta asignatura." />
        <QuickAddTask subjectId={data.subject.id} label="Nueva tarea de la asignatura" placeholder="Añadir deberes o una tarea y pulsar Intro" />
      </section>
      <section className={card} aria-labelledby="h-obj-asig">
        <h2 id="h-obj-asig" className={h2}>Objetivos relacionados</h2>
        {data.goals.length ? data.goals.map((g) => <GoalRow key={g.id} g={g} run={run} onOpen={() => { window.location.href = `/objetivos?vista=${g.level}&fecha=${g.periodStart}&objetivo=${g.id}`; }} />)
          : <p className="text-sm text-muted">Ningún objetivo con esta asignatura. Al crear un objetivo medible de horas puedes elegirla.</p>}
        <Link href="/objetivos" className="self-start text-sm font-medium text-indigo-700">Ir a Objetivos</Link>
      </section>
    </div>
  );
}

function Topics({ data, run, busy }: { data: Data; run: Run; busy: boolean }) {
  const ready = useHydrated();
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  return (
    <section className={card} aria-labelledby="h-temas">
      <h2 id="h-temas" className={h2}>Temas y unidades</h2>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => createTopicAction(data.subject.id, name)); if (r?.ok) setName(""); }}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Tema 1: Números reales" aria-label="Nuevo tema" maxLength={120} />
        <button className="btn btn-primary h-10" disabled={busy || !ready}>Añadir</button>
      </form>
      {data.topics.length ? (
        <ol className="flex flex-col gap-2">
          {data.topics.map((t) => {
            const n = data.materials.filter((m) => m.topicId === t.id).length;
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
                {edit?.id === t.id ? (
                  <form className="flex flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => updateTopicAction(t.id, { name: edit.name })); if (r?.ok) setEdit(null); }}>
                    <input className="input h-8" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="Nombre del tema" autoFocus />
                    <button className="btn btn-primary h-8">Guardar</button><button type="button" className="btn h-8" onClick={() => setEdit(null)}>Cancelar</button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 text-sm font-medium">{t.name}</span>
                    <span className="text-xs text-muted">{n} {n === 1 ? "material" : "materiales"}</span>
                    <button className="btn h-8 px-2" aria-label={`Renombrar «${t.name}»`} onClick={() => setEdit({ id: t.id, name: t.name })}><Pencil size={14} /></button>
                    <ConfirmButton small disabled={busy} confirm={`¿Eliminar el tema «${t.name}»? Su material se conserva.`} onConfirm={() => run(() => deleteTopicAction(t.id))}>Eliminar</ConfirmButton>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      ) : <p className="text-sm text-muted">Añade los temas del curso para organizar el material y los exámenes.</p>}
    </section>
  );
}

function TopicPicker({ topics, value, onChange, label }: { topics: Topic[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  if (!topics.length) return <p className="text-xs text-muted">Sin temas todavía (añádelos en «Temas»).</p>;
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {topics.map((t) => (
        <button key={t.id} type="button" aria-pressed={value.includes(t.id)} onClick={() => onChange(value.includes(t.id) ? value.filter((x) => x !== t.id) : [...value, t.id])}
          className={clsx("rounded-full border px-2.5 py-1 text-xs font-medium", value.includes(t.id) ? "border-brand bg-brand-soft text-indigo-800" : "border-line bg-white text-[#3b3e47]")}>{t.name}</button>
      ))}
    </div>
  );
}
export { TopicPicker };

function Exams({ data, today, run, busy }: { data: Data; today: string; run: Run; busy: boolean }) {
  const ready = useHydrated();
  const [form, setForm] = useState<{ date: string; time: string; duration: number; topicIds: string[]; notes: string; title: string } | null>(null);
  const [plan, setPlan] = useState<{ id: string; hours: number; block: number } | null>(null);
  const [topicsEdit, setTopicsEdit] = useState<{ id: string; topicIds: string[] } | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <section className={card} aria-labelledby="h-exs">
        <div className="flex items-center gap-2">
          <h2 id="h-exs" className={`${h2} flex-1`}>Exámenes</h2>
          <button className="btn btn-primary" onClick={() => setForm({ date: today, time: "", duration: 60, topicIds: [], notes: "", title: "" })}><Plus size={15} aria-hidden />Añadir examen</button>
        </div>
        {form && (
          <form className="flex flex-col gap-3 rounded-xl bg-[#f6f6f9] p-3" aria-label="Nuevo examen" onSubmit={async (e) => {
            e.preventDefault();
            const startMin = form.time ? parseTime(form.time, 0, 27 * 60) : null;
            const r = await run(() => createExamAction({ subjectId: data.subject.id, title: form.title || undefined, date: form.date, startMin, durationMin: form.duration, topicIds: form.topicIds, notes: form.notes || null }));
            if (r?.ok) setForm(null);
          }}>
            <div className="grid gap-2 sm:grid-cols-4">
              <label className={`${fieldLabel} sm:col-span-4`}>Título (opcional)<input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={`Examen de ${data.subject.name}`} /></label>
              <label className={fieldLabel}>Fecha<input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /></label>
              <label className={fieldLabel}>Hora (opcional)<input type="time" className="input" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
              <label className={fieldLabel}>Duración (min)<input type="number" className="input" min={5} max={480} value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })} /></label>
            </div>
            <span className="text-[12.5px] font-medium text-[#3b3e47]">Temario que entra</span>
            <TopicPicker topics={data.topics} value={form.topicIds} onChange={(v) => setForm({ ...form, topicIds: v })} label="Temario del examen" />
            <label className={fieldLabel}>Notas (opcional)<textarea className="input h-16 py-2" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="p. ej. entran los ejercicios de la página 45" /></label>
            <div className="flex gap-2"><button className="btn btn-primary" disabled={busy || !ready}>Guardar examen</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button></div>
          </form>
        )}
        {data.exams.length ? data.exams.map((e) => (
          <div key={e.id} className={clsx("flex flex-col gap-2 rounded-xl border border-line p-3", e.date < today && "opacity-70")}>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-semibold">{e.title}</span>
              <span className="text-sm text-muted">{longDate(e.date)}{e.startMin != null ? ` · ${formatMinutes(e.startMin)}` : ""}</span>
              {e.date >= today && <span className="text-sm font-medium text-red-700">{daysUntil(e.date, today)}</span>}
            </div>
            {topicsEdit?.id === e.id ? (
              <div className="flex flex-col gap-2">
                <TopicPicker topics={data.topics} value={topicsEdit.topicIds} onChange={(v) => setTopicsEdit({ id: e.id, topicIds: v })} label="Temario del examen" />
                <div className="flex gap-2"><button className="btn btn-primary h-8" disabled={busy} onClick={async () => { const r = await run(() => setExamTopicsAction(e.id, topicsEdit.topicIds)); if (r?.ok) setTopicsEdit(null); }}>Guardar temario</button><button className="btn h-8" onClick={() => setTopicsEdit(null)}>Cancelar</button></div>
              </div>
            ) : (
              <p className="text-sm">{e.topics.length ? <>Entra: {e.topics.map((t) => t.name).join(", ")}</> : <span className="text-muted">Temario sin indicar.</span>}
                <button className="ml-2 text-xs font-medium text-indigo-700" onClick={() => setTopicsEdit({ id: e.id, topicIds: e.topics.map((t) => t.id) })}>Cambiar temario</button></p>
            )}
            {e.notes && <p className="text-xs text-muted">{e.notes}</p>}
            <div className="flex flex-wrap gap-2">
              {e.date > today && (plan?.id === e.id ? (
                <form className="flex flex-wrap items-end gap-2" onSubmit={async (ev) => { ev.preventDefault(); const r = await run(() => planExamStudyAction(e.id, plan.hours, plan.block)); if (r?.ok) setPlan(null); }}>
                  <label className={fieldLabel}>Horas de estudio<input type="number" className="input h-8 w-24" min={0.5} max={80} step={0.5} value={plan.hours} onChange={(x) => setPlan({ ...plan, hours: Number(x.target.value) })} /></label>
                  <label className={fieldLabel}>Bloques de
                    <select className="input h-8 w-auto" value={plan.block} onChange={(x) => setPlan({ ...plan, block: Number(x.target.value) })}>{[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
                  </label>
                  <button className="btn btn-primary h-8" disabled={busy || !ready}>Repartir</button>
                  <button type="button" className="btn h-8" onClick={() => setPlan(null)}>Cancelar</button>
                </form>
              ) : (
                <button className="btn h-8" onClick={() => setPlan({ id: e.id, hours: Math.max(2, e.topics.length * 1.5), block: 60 })}><CalendarPlus size={14} aria-hidden />Planificar el estudio</button>
              ))}
              <Link className="btn h-8" href={`/calendario?vista=dia&fecha=${e.date}`}>Ver en el calendario</Link>
              <ConfirmButton small disabled={busy} confirm={`¿Eliminar «${e.title}»?`} onConfirm={() => run(() => deleteActivityAction(e.id))}>Eliminar</ConfirmButton>
            </div>
          </div>
        )) : <p className="text-sm text-muted">Sin exámenes. Al añadir uno aparece en el calendario y puedes repartir el estudio hasta esa fecha.</p>}
        <p className="text-xs text-muted">«Planificar el estudio» crea bloques de estudio por tema y los coloca en tus huecos libres antes del examen (según tu disponibilidad de Configuración). Lo que no quepa queda en «Por planificar».</p>
      </section>
    </div>
  );
}

function History({ data }: { data: Data }) {
  const tests = data.items.filter((i) => i.score != null);
  const avg = tests.length ? tests.reduce((a, i) => a + Number(i.score), 0) / tests.length : null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card} aria-labelledby="h-sesiones">
        <h2 id="h-sesiones" className={h2}>Sesiones de estudio completadas (últimos 90 días)</h2>
        <p className="-mt-1 text-xs text-muted">Total: {(data.sessions.reduce((a, s) => a + s.durationMin, 0) / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })} h en {data.sessions.length} sesiones.</p>
        {data.sessions.length ? data.sessions.slice(0, 40).map((x) => (
          <div key={x.key} className="flex gap-2 text-sm"><span className="w-28 flex-none text-muted">{longDate(x.date).split(",")[0].slice(0, 3)} {x.date.slice(8)}/{x.date.slice(5, 7)}</span><span className="min-w-0 flex-1 truncate">{x.title}</span><span className="text-muted">{x.durationMin} min</span></div>
        )) : <p className="text-sm text-muted">Marca como hechas tus sesiones de estudio en el calendario y aparecerán aquí.</p>}
      </section>
      <section className={card} aria-labelledby="h-ia-hist">
        <h2 id="h-ia-hist" className={h2}>Con la IA</h2>
        {avg != null && <p className="-mt-1 text-xs text-muted">Nota media de tests y exámenes: {avg.toLocaleString("es-ES", { maximumFractionDigits: 1 })}</p>}
        {data.items.length ? data.items.map((i) => (
          <Link key={i.id} href={`/estudios/${data.subject.id}/item/${i.id}`} className="flex items-center gap-2 rounded-xl bg-[#f6f6f9] px-3 py-2 text-sm">
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-800">{KIND_LABEL[i.kind] ?? i.kind}</span>
            <span className="min-w-0 flex-1 truncate">{i.title}</span>
            {i.score != null ? <span className="font-semibold tabular-nums">{Number(i.score).toLocaleString("es-ES")}</span> : (i.kind === "test" || i.kind === "examen") && !i.completedAt ? <span className="text-xs text-amber-700">Sin hacer</span> : null}
          </Link>
        )) : <p className="text-sm text-muted">Aún no has usado las herramientas de IA en esta asignatura.</p>}
      </section>
    </div>
  );
}
