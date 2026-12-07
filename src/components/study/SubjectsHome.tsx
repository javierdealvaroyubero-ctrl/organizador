"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarClock, Plus } from "lucide-react";
import { longDate } from "@/lib/dates";
import { createSubjectAction } from "@/app/study-actions";
import { PageHeader } from "../PageHeader";
import { fieldLabel } from "../Panel";
import { Toast } from "../calendar/Toast";
import { useCalendarMutation } from "../calendar/useCalendarMutation";
import { useHydrated } from "../useHydrated";

type Exam = { id: string; title: string; subjectId: string | null; date: string; topics: { id: string; name: string }[] };
type SubjectCard = { id: string; name: string; color: string; teacher: string | null; materials: number; topics: number; nextExam: Exam | null; weekStudyMin: number };
const COLORS = ["#2563EB", "#EA580C", "#0D9488", "#A16207", "#7C3AED", "#16A34A", "#BE123C", "#4F46E5", "#0891B2", "#DB2777"];

export function daysUntil(date: string, today: string) {
  const d = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
  return d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`;
}

export function SubjectsHome({ subjects, exams, today }: { subjects: SubjectCard[]; exams: Exam[]; today: string }) {
  const ready = useHydrated();
  const router = useRouter();
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const [adding, setAdding] = useState(subjects.length === 0);
  const [name, setName] = useState("");
  const [teacher, setTeacher] = useState("");
  const [color, setColor] = useState(COLORS[subjects.length % COLORS.length]);
  const subjectName = (id: string | null) => subjects.find((s) => s.id === id)?.name ?? "";

  return (
    <>
      <PageHeader title="Estudios" subtitle="Asignaturas, exámenes, material y herramientas de estudio con IA">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} aria-hidden />Nueva asignatura</button>
      </PageHeader>
      {adding && (
        <form className="card flex flex-col gap-3" aria-label="Nueva asignatura" onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(() => createSubjectAction({ name, color, teacher: teacher || null }));
          if (r?.ok) { setName(""); setTeacher(""); setAdding(false); if (r.id) router.push(`/estudios/${r.id}`); }
        }}>
          <h2 className="text-[15px] font-semibold">Nueva asignatura</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={fieldLabel}>Nombre<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Matemáticas" maxLength={120} /></label>
            <label className={fieldLabel}>Profesor o profesora (opcional)<input className="input" value={teacher} onChange={(e) => setTeacher(e.target.value)} maxLength={120} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Color">
            <span className="text-[12.5px] font-medium text-[#3b3e47]">Color</span>
            {COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)}
              className={`size-7 rounded-full ring-offset-2 ${color === c ? "ring-2 ring-ink" : ""}`} style={{ background: c }} />)}
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={busy || !ready}>Crear asignatura</button>
            {subjects.length > 0 && <button type="button" className="btn" onClick={() => setAdding(false)}>Cancelar</button>}
          </div>
        </form>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid content-start gap-3 sm:grid-cols-2">
          {subjects.map((s) => (
            <Link key={s.id} href={`/estudios/${s.id}`} className="card flex flex-col gap-2 transition-shadow hover:shadow-md" style={{ borderTop: `4px solid ${s.color}` }}>
              <span className="text-[16px] font-semibold">{s.name}</span>
              {s.teacher && <span className="-mt-1.5 text-xs text-muted">{s.teacher}</span>}
              <span className="text-xs text-muted">{s.topics} {s.topics === 1 ? "tema" : "temas"} · {s.materials} {s.materials === 1 ? "material" : "materiales"} · {(s.weekStudyMin / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })} h de estudio esta semana</span>
              {s.nextExam && <span className="text-xs font-medium text-red-700">Examen {daysUntil(s.nextExam.date, today)} ({longDate(s.nextExam.date).toLowerCase()})</span>}
            </Link>
          ))}
          {!subjects.length && !adding && <p className="text-sm text-muted">Aún no tienes asignaturas.</p>}
        </div>
        <section className="card flex flex-col gap-3 self-start" aria-labelledby="h-examenes">
          <h2 id="h-examenes" className="flex items-center gap-2 text-[15px] font-semibold"><CalendarClock size={16} aria-hidden />Próximos exámenes</h2>
          {exams.length ? exams.slice(0, 8).map((e) => (
            <Link key={e.id} href={e.subjectId ? `/estudios/${e.subjectId}?tab=examenes` : "#"} className="flex flex-col rounded-xl bg-[#f6f6f9] px-3 py-2">
              <span className="text-sm font-medium">{e.title}</span>
              <span className="text-xs text-muted">{longDate(e.date)} · {daysUntil(e.date, today)}{e.topics.length ? ` · ${e.topics.map((t) => t.name).join(", ")}` : ""}</span>
              {!e.title.includes(subjectName(e.subjectId)) && <span className="text-xs text-muted">{subjectName(e.subjectId)}</span>}
            </Link>
          )) : <p className="text-sm text-muted">No hay exámenes próximos. Añádelos desde cada asignatura.</p>}
          <p className="flex items-center gap-1.5 text-xs text-muted"><BookOpen size={13} aria-hidden />Dentro de cada asignatura: temas, material y herramientas de IA.</p>
        </section>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </>
  );
}
