"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Mic, MicOff, Send, TriangleAlert, Undo2, X } from "lucide-react";
import clsx from "clsx";
import { assistantChatAction, cancelAssistantAction, confirmAssistantAction } from "@/app/assistant-actions";
import { undoAction } from "@/app/calendar-actions";
import type { AssistantView, ViewEvent } from "@/server/assistant/chat";
import { Markdown } from "../Markdown";
import { useHydrated } from "../useHydrated";
import { useSettle } from "../useSettle";

const SUGGESTIONS = [
  "¿Qué tengo hoy?",
  "¿Qué tengo esta semana?",
  "Organízame la semana",
  "Apunta una tarea: llamar al dentista mañana",
  "El lunes es festivo",
  "¿Cómo voy con mis objetivos?",
  "¿Cuándo son mis próximos exámenes?",
  "¿Qué entrenamientos tengo esta semana?",
];

type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
function speechCtor(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Chat con el asistente: respuestas, cambios hechos (con «Deshacer») y propuestas que hay que confirmar. */
export function AssistantChat({ initial, compact = false, onConversation }: { initial: AssistantView | null; compact?: boolean; onConversation?: (id: string) => void }) {
  const ready = useHydrated();
  const settle = useSettle();
  const [view, setView] = useState<AssistantView | null>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const rec = useRef<SpeechRec | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setView(initial); }, [initial]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [view, pending]);
  useEffect(() => () => { rec.current?.stop(); }, []);

  const send = async (raw: string) => {
    const msg = raw.trim();
    if (!msg || busy) return;
    setBusy(true);
    setError(null);
    setPending(msg);
    setText("");
    try {
      const r = await assistantChatAction({ conversationId: view?.id ?? null, message: msg });
      if (r.ok) {
        if (!view || view.id !== r.chat.id) onConversation?.(r.chat.id);
        setView(r.chat);
        if (r.changed) settle();
      } else { setError(r.error); setText(msg); }
    } catch {
      setError("No se ha podido enviar. Revisa la conexión e inténtalo de nuevo.");
      setText(msg);
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  /** Cambia el estado de un evento en la vista sin recargar la conversación. */
  const patchEvent = (match: (e: ViewEvent) => boolean, patch: Partial<ViewEvent>) => setView((v) => v && ({
    ...v, messages: v.messages.map((m) => ({ ...m, events: m.events.map((e) => (match(e) ? ({ ...e, ...patch } as ViewEvent) : e)) })),
  }));

  const act = async (key: string, fn: () => Promise<void>) => {
    setWorking(key);
    setError(null);
    try { await fn(); } catch { setError("No se ha podido completar. Revisa la conexión e inténtalo de nuevo."); } finally { setWorking(null); }
  };
  const confirm = (actionId: string) => act(actionId, async () => {
    const r = await confirmAssistantAction(actionId);
    if (r.ok) { patchEvent((e) => e.type === "confirmar" && e.actionId === actionId, { status: "hecha", result: r.message, changeId: r.changeId }); settle(); }
    else { patchEvent((e) => e.type === "confirmar" && e.actionId === actionId, { status: "fallida", result: r.error }); }
  });
  const cancel = (actionId: string) => act(actionId, async () => {
    const r = await cancelAssistantAction(actionId);
    if (r.ok) patchEvent((e) => e.type === "confirmar" && e.actionId === actionId, { status: "cancelada" });
    else setError(r.error);
  });
  const undo = (changeId: string) => act(changeId, async () => {
    const r = await undoAction(changeId);
    if (r.ok) { patchEvent((e) => e.changeId === changeId, { undone: true }); settle(); }
    else setError(r.error);
  });

  const Speech = ready ? speechCtor() : null;
  const dictate = () => {
    if (!Speech) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new Speech();
    r.lang = "es-ES";
    r.interimResults = false;
    r.continuous = false;
    const before = text;
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0].transcript).join(" ").trim();
      if (said) setText(`${before ? `${before} ` : ""}${said}`);
    };
    r.onend = () => { setListening(false); input.current?.focus(); };
    r.onerror = () => { setListening(false); setError("No se ha podido usar el micrófono. Revisa el permiso del navegador."); };
    rec.current = r;
    setListening(true);
    r.start();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="log" aria-label="Conversación con el asistente" className={clsx("flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto", compact ? "p-4" : "p-1")}>
        {!view?.messages.length && !pending && (
          <div className="flex flex-col gap-3">
            <p className="rounded-xl bg-[#f6f6f9] p-3.5 text-sm leading-relaxed text-muted">
              Escribe o dicta lo que necesites: consulto tus datos reales y hago los cambios. Lo que se puede deshacer lo hago al momento;
              borrar cosas, marcar festivos o reorganizar la semana te lo propongo para que lo confirmes.
            </p>
            <div className="flex flex-wrap gap-2" aria-label="Sugerencias">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-[13px] hover:bg-[#f4f4f7]" disabled={!ready || busy} onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {view?.messages.map((m, i) => (
          <div key={i} className={clsx("flex max-w-[94%] flex-col gap-2", m.role === "user" ? "self-end" : "self-start")}>
            {m.role === "user"
              ? <p className="whitespace-pre-wrap rounded-2xl bg-brand px-3.5 py-2.5 text-sm text-white">{m.text}</p>
              : m.text && <div className="rounded-2xl bg-[#f4f4f8] px-3.5 py-2.5"><Markdown>{m.text}</Markdown></div>}
            {m.events.map((e, j) => <EventCard key={j} e={e} working={working} onConfirm={confirm} onCancel={cancel} onUndo={undo} />)}
          </div>
        ))}
        {pending && (
          <>
            <p className="max-w-[94%] self-end whitespace-pre-wrap rounded-2xl bg-brand px-3.5 py-2.5 text-sm text-white">{pending}</p>
            <div className="self-start rounded-2xl bg-[#f4f4f8] px-3.5 py-2.5 text-sm text-muted" role="status">Consultando tus datos y pensando…</div>
          </>
        )}
        <div ref={end} />
      </div>
      {error && <p role="alert" className={clsx("rounded-xl bg-red-50 p-3 text-sm text-red-800", compact ? "mx-4 mb-2" : "my-2")}>{error}</p>}
      <form className={clsx("flex items-end gap-2", compact ? "border-t border-line p-3" : "pt-3")} onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea ref={input} className="input h-12 max-h-40 min-h-12 flex-1 resize-y py-2.5" value={text} onChange={(e) => setText(e.target.value)}
          placeholder={listening ? "Escuchando…" : "Escribe aquí… p. ej. «mueve el estudio de mates a las 18:00»"} aria-label="Mensaje para el asistente" maxLength={4000}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} />
        {Speech && (
          <button type="button" className={clsx("btn h-12 px-3", listening && "border-red-300 bg-red-50 text-red-700")} onClick={dictate} aria-label={listening ? "Dejar de dictar" : "Dictar"} aria-pressed={listening}>
            {listening ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
        )}
        <button className="btn btn-primary h-12" disabled={busy || !ready || !text.trim()} aria-label="Enviar"><Send size={16} /></button>
      </form>
    </div>
  );
}

function EventCard({ e, working, onConfirm, onCancel, onUndo }: {
  e: ViewEvent; working: string | null; onConfirm: (id: string) => void; onCancel: (id: string) => void; onUndo: (changeId: string) => void;
}) {
  const undoBtn = (changeId: string | null, undone: boolean) => changeId && (undone
    ? <span className="text-xs font-medium text-muted">Deshecho</span>
    : <button type="button" className="btn h-8 px-2.5 text-xs" disabled={working === changeId} onClick={() => onUndo(changeId)}><Undo2 size={14} aria-hidden />Deshacer</button>);

  if (e.type === "cambio") {
    return (
      <div data-testid="evento-asistente" className={clsx("flex flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-sm", e.undone ? "border-line bg-white text-muted" : "border-emerald-200 bg-emerald-50")}>
        <div className="flex items-start gap-2">
          <Check size={16} className="mt-0.5 flex-none text-emerald-700" aria-hidden />
          <span className={clsx("flex-1", e.undone && "line-through")}>{e.summary}</span>
          {undoBtn(e.changeId, e.undone)}
        </div>
        {e.conflicts?.map((c, i) => <p key={i} className="flex gap-1.5 text-xs text-amber-800"><TriangleAlert size={13} className="mt-0.5 flex-none" aria-hidden />{c}</p>)}
      </div>
    );
  }
  const busy = working === e.actionId;
  return (
    <div data-testid="evento-asistente" role="group" aria-label={e.status === "pendiente" ? "Propuesta pendiente de confirmar" : "Propuesta"}
      className={clsx("flex flex-col gap-2 rounded-xl border px-3 py-2.5 text-sm",
        e.status === "pendiente" ? "border-amber-300 bg-amber-50" : e.status === "hecha" ? "border-emerald-200 bg-emerald-50" : "border-line bg-white text-muted")}>
      <div className="text-xs font-semibold tracking-wide uppercase">
        {{ pendiente: "Necesita tu confirmación", en_curso: "Aplicando…", hecha: "Confirmado", cancelada: "Cancelado", fallida: "No se ha podido hacer" }[e.status] ?? e.status}
      </div>
      <p className={clsx(e.status === "cancelada" && "line-through")}>{e.summary}</p>
      {e.status === "pendiente" && (
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary h-9" disabled={busy} onClick={() => onConfirm(e.actionId)}><Check size={15} aria-hidden />Confirmar</button>
          <button type="button" className="btn h-9" disabled={busy} onClick={() => onCancel(e.actionId)}><X size={15} aria-hidden />Cancelar</button>
        </div>
      )}
      {(e.status === "hecha" || e.status === "fallida") && e.result && (
        <div className="flex items-center gap-2">
          <p className={clsx("flex-1 text-xs", e.status === "fallida" ? "text-red-800" : "text-emerald-900")}>{e.result}</p>
          {e.status === "hecha" && undoBtn(e.changeId, e.undone)}
        </div>
      )}
    </div>
  );
}
