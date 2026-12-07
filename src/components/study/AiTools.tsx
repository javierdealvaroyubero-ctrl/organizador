"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpenCheck, CheckCheck, FileText, GraduationCap, Lightbulb, ListChecks, PenLine, RotateCcw } from "lucide-react";
import clsx from "clsx";
import { correctAction, exercisesAction, explainAction, makeQuizAction, summarizeAction } from "@/app/study-actions";
import type { ToolResult } from "@/server/study/tools";
import { fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { useSettle } from "../useSettle";
import { TopicPicker } from "./SubjectApp";
import type { MaterialRow } from "./MaterialTab";

export type Mistake = { itemId: string; itemTitle: string; question: { question: string; concept: string; answer: string; options: string[]; correctIndex: number }; answer: number | string | null; feedback: string };
type Tool = "resumen" | "test" | "examen" | "ejercicios" | "explicar" | "corregir" | "errores";

const TOOLS: { id: Tool; label: string; desc: string; icon: typeof FileText }[] = [
  { id: "resumen", label: "Resumen", desc: "Breve, medio o extenso, citando tus apuntes", icon: FileText },
  { id: "test", label: "Test", desc: "Preguntas tipo test con explicación de cada opción", icon: ListChecks },
  { id: "examen", label: "Modo examen", desc: "Sin ver respuestas hasta entregarlo; se corrige al final", icon: GraduationCap },
  { id: "ejercicios", label: "Ejercicios similares", desc: "Nuevos ejercicios parecidos a los tuyos, con solución", icon: PenLine },
  { id: "explicar", label: "Explicar un concepto", desc: "Explicación clara basada en tu material", icon: Lightbulb },
  { id: "corregir", label: "Corregir una respuesta", desc: "Pega un ejercicio y tu respuesta", icon: CheckCheck },
  { id: "errores", label: "Repaso de errores", desc: "Tus fallos y un examen nuevo centrado en ellos", icon: RotateCcw },
];
const TYPE_LABEL = { test: "Tipo test", verdadero_falso: "Verdadero/falso", respuesta_corta: "Respuesta corta", desarrollo: "Desarrollo" } as const;

export function AiTools({ subjectId, topics, materials, mistakes }: { subjectId: string; topics: { id: string; name: string }[]; materials: MaterialRow[]; mistakes: Mistake[] }) {
  const ready = useHydrated();
  const router = useRouter();
  const settle = useSettle(); // la navegación tras la acción a veces se quedaba en espera (ver useSettle)
  const [tool, setTool] = useState<Tool>("resumen");
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [materialIds, setMaterialIds] = useState<string[]>([]);
  const [length, setLength] = useState<"breve" | "media" | "extensa">("media");
  const [n, setN] = useState(10);
  const [difficulty, setDifficulty] = useState<"facil" | "media" | "dificil">("media");
  const [types, setTypes] = useState<(keyof typeof TYPE_LABEL)[]>(["test", "verdadero_falso", "respuesta_corta"]);
  const [exDiff, setExDiff] = useState<"igual" | "mas_facil" | "mas_dificil">("igual");
  const [concept, setConcept] = useState("");
  const [level, setLevel] = useState<"sencilla" | "normal" | "profunda">("normal");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usable = materials.filter((m) => m.textStatus === "listo");
  const visibleMaterials = topicIds.length ? usable.filter((m) => m.topicId && topicIds.includes(m.topicId)) : usable;
  const concepts = [...new Set(mistakes.map((m) => m.question.concept).filter(Boolean))];

  const go = async (fn: () => Promise<ToolResult>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r.ok) { router.push(`/estudios/${subjectId}/item/${r.id}`); settle(); }
      else setError(r.error);
    } catch {
      setError("No se ha podido completar. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const sel = { subjectId, topicIds, materialIds: materialIds.filter((id) => visibleMaterials.some((m) => m.id === id)) };
    if (tool === "resumen") go(() => summarizeAction({ ...sel, length }));
    if (tool === "test") go(() => makeQuizAction({ ...sel, n, difficulty, types: ["test"], mode: "test" }));
    if (tool === "examen") go(() => makeQuizAction({ ...sel, n, difficulty, types, mode: "examen" }));
    if (tool === "ejercicios") go(() => exercisesAction({ ...sel, n: Math.min(n, 15), difficulty: exDiff }));
    if (tool === "explicar") go(() => explainAction({ subjectId, concept, level }));
    if (tool === "corregir") go(() => correctAction({ subjectId, question, answer }));
    if (tool === "errores") go(() => makeQuizAction({ subjectId, topicIds: [], materialIds: [], n: Math.min(Math.max(concepts.length, 5), 20), difficulty: "media", types: ["test", "respuesta_corta"], mode: "examen", focus: concepts.slice(0, 40) }));
  };
  const needsMaterial = ["resumen", "test", "examen", "ejercicios"].includes(tool);

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <nav className="grid content-start gap-2 sm:grid-cols-2 lg:grid-cols-1" aria-label="Herramientas de estudio">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" onClick={() => { setTool(t.id); setError(null); }} aria-pressed={tool === t.id}
            className={clsx("flex items-start gap-2.5 rounded-xl border p-3 text-left", tool === t.id ? "border-brand bg-brand-soft" : "border-line bg-white hover:bg-[#f8f8fb]")}>
            <t.icon size={18} className="mt-0.5 flex-none text-indigo-700" aria-hidden />
            <span><span className="block text-sm font-semibold">{t.label}</span><span className="text-xs text-muted">{t.desc}</span></span>
          </button>
        ))}
      </nav>
      <form className="card flex flex-col gap-4" onSubmit={submit} aria-label={TOOLS.find((t) => t.id === tool)!.label}>
        <h2 className="text-[16px] font-semibold">{TOOLS.find((t) => t.id === tool)!.label}</h2>
        {needsMaterial && (
          <>
            {!usable.length && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Aún no hay material con texto en esta asignatura. Súbelo en la pestaña «Material».</p>}
            <div className="flex flex-col gap-1.5"><span className="text-[12.5px] font-medium text-[#3b3e47]">Temas (vacío = todos)</span>
              <TopicPicker topics={topics.map((t) => ({ ...t, notes: null, sortOrder: 0 }))} value={topicIds} onChange={setTopicIds} label="Temas" /></div>
            {visibleMaterials.length > 0 && (
              <div className="flex flex-col gap-1.5"><span className="text-[12.5px] font-medium text-[#3b3e47]">Material concreto (vacío = todo el de los temas elegidos)</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Material">
                  {visibleMaterials.map((m) => (
                    <button key={m.id} type="button" aria-pressed={materialIds.includes(m.id)} onClick={() => setMaterialIds(materialIds.includes(m.id) ? materialIds.filter((x) => x !== m.id) : [...materialIds, m.id])}
                      className={clsx("max-w-[240px] truncate rounded-full border px-2.5 py-1 text-xs", materialIds.includes(m.id) ? "border-brand bg-brand-soft text-indigo-800" : "border-line bg-white")}>{m.title}</button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {tool === "resumen" && (
          <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1 text-[12.5px] font-medium text-[#3b3e47]">Extensión</legend>
            {(["breve", "media", "extensa"] as const).map((l) => <label key={l} className="flex items-center gap-1.5"><input type="radio" name="len" className="accent-indigo-600" checked={length === l} onChange={() => setLength(l)} />{l === "breve" ? "Breve" : l === "media" ? "Media" : "Extensa"}</label>)}
          </fieldset>
        )}
        {(tool === "test" || tool === "examen" || tool === "ejercicios") && (
          <div className="grid grid-cols-2 gap-3">
            <label className={fieldLabel}>{tool === "ejercicios" ? "Número de ejercicios" : "Número de preguntas"}
              <input type="number" className="input" min={1} max={tool === "ejercicios" ? 15 : 30} value={n} onChange={(e) => setN(Number(e.target.value))} /></label>
            {tool === "ejercicios" ? (
              <label className={fieldLabel}>Dificultad
                <select className="input" value={exDiff} onChange={(e) => setExDiff(e.target.value as typeof exDiff)}><option value="igual">Como los originales</option><option value="mas_facil">Algo más fáciles</option><option value="mas_dificil">Algo más difíciles</option></select></label>
            ) : (
              <label className={fieldLabel}>Dificultad
                <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}><option value="facil">Fácil</option><option value="media">Media</option><option value="dificil">Difícil</option></select></label>
            )}
          </div>
        )}
        {tool === "examen" && (
          <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1 text-[12.5px] font-medium text-[#3b3e47]">Tipos de pregunta</legend>
            {(Object.keys(TYPE_LABEL) as (keyof typeof TYPE_LABEL)[]).map((t) => (
              <label key={t} className="flex items-center gap-1.5"><input type="checkbox" className="accent-indigo-600" checked={types.includes(t)} onChange={() => setTypes(types.includes(t) ? types.filter((x) => x !== t) : [...types, t])} />{TYPE_LABEL[t]}</label>
            ))}
          </fieldset>
        )}
        {tool === "explicar" && (
          <>
            <label className={fieldLabel}>¿Qué quieres entender?<textarea className="input h-24 py-2" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="p. ej. ¿Qué es la fotosíntesis y por qué es importante?" maxLength={1000} /></label>
            <label className={fieldLabel}>Nivel<select className="input" value={level} onChange={(e) => setLevel(e.target.value as typeof level)}><option value="sencilla">Muy sencilla</option><option value="normal">Normal</option><option value="profunda">Profunda</option></select></label>
          </>
        )}
        {tool === "corregir" && (
          <>
            <label className={fieldLabel}>Enunciado del ejercicio o pregunta<textarea className="input h-24 py-2" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={5000} /></label>
            <label className={fieldLabel}>Tu respuesta<textarea className="input h-32 py-2" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={10000} /></label>
          </>
        )}
        {tool === "errores" && (
          <div className="flex flex-col gap-2">
            {mistakes.length ? (
              <>
                <p className="text-sm">Has fallado {mistakes.length} {mistakes.length === 1 ? "pregunta" : "preguntas"} en tus tests y exámenes. Conceptos a repasar:</p>
                <div className="flex flex-wrap gap-1.5">{concepts.map((c) => <span key={c} className="rounded-full bg-red-50 px-2.5 py-1 text-xs text-red-800">{c}</span>)}</div>
                <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                  {mistakes.slice(0, 20).map((m, i) => (
                    <li key={i} className="rounded-xl bg-[#f6f6f9] p-2.5 text-sm">
                      <p className="font-medium">{m.question.question}</p>
                      <p className="text-xs text-red-700">Tu respuesta: {typeof m.answer === "number" ? m.question.options[m.answer] : m.answer || "(sin responder)"}</p>
                      <p className="text-xs text-emerald-800">Correcta: {m.question.correctIndex >= 0 ? m.question.options[m.question.correctIndex] : m.question.answer}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="text-sm text-muted">Aún no tienes errores registrados. Haz un test o un examen y aquí aparecerán las preguntas falladas.</p>}
          </div>
        )}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button className="btn btn-primary self-start" disabled={busy || !ready || (tool === "errores" && !mistakes.length)}>
          <BookOpenCheck size={15} aria-hidden />{busy ? "La IA está trabajando… (puede tardar un minuto)" : tool === "errores" ? "Nuevo examen con mis errores" : tool === "corregir" ? "Corregir" : tool === "explicar" ? "Explicar" : "Generar"}
        </button>
      </form>
    </div>
  );
}
