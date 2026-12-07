"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import clsx from "clsx";
import { deleteStudyItemAction, makeQuizAction, submitAnswersAction } from "@/app/study-actions";
import type { QuizQuestion, QuizResult } from "@/server/study/tools";
import type { Source } from "@/server/study/context";
import { Markdown } from "../Markdown";
import { useSettle } from "../useSettle";
import { PageHeader } from "../PageHeader";
import { ConfirmButton } from "../Panel";
import { useHydrated } from "../useHydrated";
import { KIND_LABEL } from "@/lib/study-tabs";

type Item = {
  id: string; kind: string; title: string; params: Record<string, unknown>; content: Record<string, unknown>;
  result: QuizResult | null; score: string | null; sources: Source[]; topicIds: string[]; createdAt: string;
};

export function StudyItemView({ subject, item }: { subject: { id: string; name: string }; item: Item }) {
  const router = useRouter();
  const back = `/estudios/${subject.id}?tab=${item.kind === "test" || item.kind === "examen" ? "historial" : "ia"}`;
  return (
    <>
      <PageHeader title={item.title} subtitle={`${KIND_LABEL[item.kind] ?? item.kind} · ${subject.name}`}>
        <Link className="btn" href={`/estudios/${subject.id}?tab=ia`}><ArrowLeft size={15} aria-hidden />Estudiar con IA</Link>
        <ConfirmButton confirm="¿Eliminar del historial?" onConfirm={async () => { const r = await deleteStudyItemAction(item.id); if (r.ok) router.push(back); }}>Eliminar</ConfirmButton>
      </PageHeader>
      {(item.kind === "resumen" || item.kind === "explicacion") && (
        <article className="card"><Markdown>{String(item.content.markdown ?? "")}</Markdown></article>
      )}
      {(item.kind === "test" || item.kind === "examen") && <QuizView subjectId={subject.id} item={item} />}
      {item.kind === "ejercicios" && <ExercisesView exercises={(item.content.exercises as { statement: string; hint: string; solution: string; basedOn: string }[]) ?? []} />}
      {item.kind === "correccion" && <CorrectionView c={item.content as never} />}
      {item.sources.length > 0 && (
        <details className="card text-sm">
          <summary className="cursor-pointer font-medium">Fragmentos de tus apuntes usados ({item.sources.length})</summary>
          <ul className="mt-2 flex flex-col gap-1.5 text-xs text-muted">{item.sources.map((s) => <li key={s.ref}><b>[{s.ref}]</b> {s.title}, parte {s.part}: «{s.excerpt.slice(0, 180)}…»</li>)}</ul>
        </details>
      )}
    </>
  );
}

function QuizView({ subjectId, item }: { subjectId: string; item: Item }) {
  const ready = useHydrated();
  const router = useRouter();
  const settle = useSettle(); // la navegación tras la acción a veces se quedaba en espera (ver useSettle)
  const questions = (item.content.questions as QuizQuestion[]) ?? [];
  const exam = item.kind === "examen";
  const [answers, setAnswers] = useState<(number | string | null)[]>(() => item.result?.answers ?? questions.map(() => null));
  const [checked, setChecked] = useState<boolean[]>(() => questions.map(() => false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = item.result;
  const answered = answers.filter((a) => a !== null && a !== "").length;

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const r = await submitAnswersAction(item.id, answers);
      if (r.ok) { router.refresh(); settle(); } else setError(r.error);
    } catch { setError("No se ha podido entregar. Revisa la conexión."); }
    finally { setBusy(false); }
  };
  const retry = async () => {
    setBusy(true); setError(null);
    try {
      const r = await makeQuizAction({ subjectId, topicIds: item.topicIds, materialIds: [], n: Math.min(20, Math.max(5, result?.wrongConcepts.length ?? 5)), difficulty: "media", types: exam ? ((item.params.types as never) ?? ["test"]) : ["test"], mode: item.kind as "test" | "examen", focus: result?.wrongConcepts ?? [] });
      if (r.ok) { router.push(`/estudios/${subjectId}/item/${r.id}`); settle(); } else setError(r.error);
    } catch { setError("No se ha podido generar. Revisa la conexión."); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      {result && (
        <section className="card flex flex-wrap items-center gap-4" aria-label="Resultado">
          <div><span className="text-4xl font-bold tabular-nums" data-testid="quiz-score">{item.score != null ? Number(item.score).toLocaleString("es-ES") : "—"}</span><span className="text-muted"> / 10</span></div>
          <p className="min-w-[200px] flex-1 text-sm text-muted">{result.perQuestion.filter((p) => p.correct).length} de {questions.length} correctas.{!result.aiGraded ? " Algunas respuestas abiertas no se han podido corregir con la IA: compáralas con la respuesta correcta." : ""}</p>
          {result.wrongConcepts.length > 0 && <button className="btn btn-primary" disabled={busy || !ready} onClick={retry}><RotateCcw size={15} aria-hidden />{busy ? "Generando…" : "Nuevo examen con lo que he fallado"}</button>}
        </section>
      )}
      {!result && exam && <p className="rounded-xl bg-brand-soft p-3 text-sm text-indigo-950">Modo examen: responde a todo y pulsa «Entregar». Verás la corrección y las explicaciones al final.</p>}
      {questions.map((q, i) => {
        const res = result?.perQuestion[i];
        const show = !!result || (!exam && checked[i]);
        const a = answers[i];
        return (
          <section key={i} className="card flex flex-col gap-3" aria-label={`Pregunta ${i + 1}`} data-testid="question">
            <p className="text-[15px] font-medium"><span className="mr-1 text-muted">{i + 1}.</span>{q.question}</p>
            {q.options.length > 0 ? (
              <div className="flex flex-col gap-2" role="radiogroup" aria-label={`Opciones de la pregunta ${i + 1}`}>
                {q.options.map((o, j) => {
                  const isCorrect = show && j === q.correctIndex;
                  const isWrongPick = show && a === j && j !== q.correctIndex;
                  return (
                    <label key={j} className={clsx("flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-sm", isCorrect ? "border-emerald-400 bg-emerald-50" : isWrongPick ? "border-red-300 bg-red-50" : a === j ? "border-brand bg-brand-soft" : "border-line")}>
                      <input type="radio" name={`q${i}`} className="mt-0.5 accent-indigo-600" checked={a === j} disabled={show} onChange={() => setAnswers(answers.map((x, k) => (k === i ? j : x)))} />
                      <span className="flex-1">{o}{show && q.optionNotes[j] && <span className="mt-1 block text-xs text-muted">{q.optionNotes[j]}</span>}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <textarea className="input h-28 py-2" value={typeof a === "string" ? a : ""} disabled={!!result} aria-label={`Respuesta a la pregunta ${i + 1}`}
                onChange={(e) => setAnswers(answers.map((x, k) => (k === i ? e.target.value : x)))} placeholder={q.type === "desarrollo" ? "Desarrolla tu respuesta…" : "Tu respuesta…"} />
            )}
            {!exam && !result && q.options.length > 0 && !checked[i] && <button className="btn self-start" disabled={a === null} onClick={() => setChecked(checked.map((c, k) => (k === i ? true : c)))}>Comprobar</button>}
            {show && (
              <div className={clsx("rounded-xl p-3 text-sm", res?.correct === false || (q.options.length && a !== q.correctIndex) ? "bg-red-50" : res?.correct === null && q.options.length === 0 ? "bg-amber-50" : "bg-emerald-50")}>
                {q.options.length > 0 ? (
                  <p className="flex items-center gap-1.5 font-medium">{a === q.correctIndex ? <><CheckCircle2 size={16} className="text-emerald-700" aria-hidden />Correcta</> : <><XCircle size={16} className="text-red-700" aria-hidden />{a === null ? "Sin responder" : "Incorrecta"}</>}</p>
                ) : res && res.correct !== null ? (
                  <p className="font-medium">{Math.round(res.score * 100)} % · {res.feedback}</p>
                ) : res ? <p>{res.feedback}</p> : null}
                {q.options.length === 0 && <p className="mt-1"><b>Respuesta correcta:</b> {q.answer}</p>}
                {q.explanation && <p className="mt-1 text-[#3b3e47]">{q.explanation}</p>}
              </div>
            )}
          </section>
        );
      })}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!result && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" disabled={busy || !ready} onClick={submit}>{busy ? "Corrigiendo…" : exam ? "Entregar examen" : "Terminar y guardar nota"}</button>
          <span className="text-sm text-muted">{answered} de {questions.length} respondidas</span>
        </div>
      )}
    </div>
  );
}

function ExercisesView({ exercises }: { exercises: { statement: string; hint: string; solution: string; basedOn: string }[] }) {
  return (
    <div className="flex flex-col gap-4">
      {exercises.map((e, i) => (
        <section key={i} className="card flex flex-col gap-2" aria-label={`Ejercicio ${i + 1}`}>
          <h2 className="text-sm font-semibold text-muted">Ejercicio {i + 1}{e.basedOn ? ` · inspirado en [${e.basedOn}]` : ""}</h2>
          <Markdown>{e.statement}</Markdown>
          {e.hint && <details className="text-sm"><summary className="cursor-pointer font-medium text-indigo-700">Ver pista</summary><div className="mt-1"><Markdown>{e.hint}</Markdown></div></details>}
          <details className="text-sm"><summary className="cursor-pointer font-medium text-indigo-700">Ver solución</summary><div className="mt-1 rounded-xl bg-[#f6f6f9] p-3"><Markdown>{e.solution}</Markdown></div></details>
        </section>
      ))}
    </div>
  );
}

function CorrectionView({ c }: { c: { verdict: string; score: number; feedback: string; correctAnswer: string; mistakes: string[] } }) {
  return (
    <section className="card flex flex-col gap-3">
      <p className="text-lg font-semibold capitalize">{c.verdict} <span className="text-muted">· {c.score.toLocaleString("es-ES")}/10</span></p>
      <Markdown>{c.feedback}</Markdown>
      {c.mistakes.length > 0 && <div><h2 className="text-sm font-semibold">Errores</h2><ul className="list-disc pl-5 text-sm">{c.mistakes.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
      <div className="rounded-xl bg-emerald-50 p-3"><h2 className="mb-1 text-sm font-semibold">Respuesta correcta</h2><Markdown>{c.correctAnswer}</Markdown></div>
    </section>
  );
}
