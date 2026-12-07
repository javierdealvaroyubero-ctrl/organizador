"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, Send, Trash2 } from "lucide-react";
import clsx from "clsx";
import { deleteStudyChatAction, studyChatAction } from "@/app/study-actions";
import type { ChatView } from "@/server/study/chat";
import { Markdown } from "../Markdown";
import { useHydrated } from "../useHydrated";

export type ChatSummary = { id: string; title: string; updatedAt: string };

/** Chat de dudas sobre los apuntes de la asignatura, con las fuentes de cada respuesta. */
export function StudyChat({ subjectId, chats, chat, hasMaterial }: { subjectId: string; chats: ChatSummary[]; chat: ChatView | null; hasMaterial: boolean }) {
  const ready = useHydrated();
  const router = useRouter();
  const [view, setView] = useState<ChatView | null>(chat);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { setView(chat); }, [chat]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [view, pending]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setBusy(true);
    setError(null);
    setPending(msg);
    setText("");
    try {
      const r = await studyChatAction({ subjectId, conversationId: view?.id ?? null, message: msg });
      if (r.ok) {
        setView(r.chat);
        if (!view) router.replace(`/estudios/${subjectId}?tab=chat&chat=${r.chat.id}`, { scroll: false });
      } else { setError(r.error); setText(msg); }
    } catch {
      setError("No se ha podido enviar. Revisa la conexión.");
      setText(msg);
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="card flex flex-col gap-2 self-start" aria-label="Conversaciones">
        <Link href={`/estudios/${subjectId}?tab=chat`} className="btn btn-primary" onClick={() => setView(null)}><MessageSquarePlus size={15} aria-hidden />Nueva conversación</Link>
        {chats.map((c) => (
          <div key={c.id} className="flex items-center gap-1">
            <Link href={`/estudios/${subjectId}?tab=chat&chat=${c.id}`} className={clsx("min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-sm", view?.id === c.id ? "bg-brand-soft font-medium" : "hover:bg-[#f4f4f7]")}>{c.title}</Link>
            <button className="btn h-7 border-transparent px-1.5" aria-label={`Borrar «${c.title}»`} onClick={async () => {
              if (!window.confirm(`¿Borrar la conversación «${c.title}»?`)) return;
              await deleteStudyChatAction(c.id);
              router.replace(`/estudios/${subjectId}?tab=chat`);
              router.refresh();
            }}><Trash2 size={14} /></button>
          </div>
        ))}
      </aside>
      <section className="card flex min-h-[60dvh] flex-col gap-3" aria-label="Chat de estudio">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" data-testid="chat-messages">
          {!view?.messages.length && !pending && (
            <div className="rounded-xl bg-[#f6f6f9] p-4 text-sm text-muted">
              Pregunta cualquier duda sobre tus apuntes de esta asignatura. La IA responde con tu material y te dice de qué fragmento sale cada cosa; si algo no está en tus apuntes, te lo dirá.
              {!hasMaterial && <p className="mt-2 text-amber-800">Todavía no hay material con texto: sube apuntes en «Material» para que las respuestas se basen en ellos.</p>}
            </div>
          )}
          {view?.messages.map((m, i) => (
            <div key={i} className={clsx("max-w-[92%] rounded-2xl px-3.5 py-2.5", m.role === "user" ? "self-end bg-brand text-white" : "self-start bg-[#f4f4f8]")}>
              {m.role === "user" ? <p className="whitespace-pre-wrap text-sm">{m.text}</p> : <Markdown>{m.text}</Markdown>}
              {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                <details className="mt-2 text-xs text-muted">
                  <summary className="cursor-pointer">Fragmentos consultados ({m.sources.length})</summary>
                  <ul className="mt-1 flex flex-col gap-1">{m.sources.map((s) => <li key={s.ref}><b>[{s.ref}]</b> {s.title}, parte {s.part}: «{s.excerpt.slice(0, 140)}…»</li>)}</ul>
                </details>
              )}
            </div>
          ))}
          {pending && (
            <>
              <div className="max-w-[92%] self-end rounded-2xl bg-brand px-3.5 py-2.5 text-sm text-white">{pending}</div>
              <div className="self-start rounded-2xl bg-[#f4f4f8] px-3.5 py-2.5 text-sm text-muted" role="status">Buscando en tus apuntes y pensando…</div>
            </>
          )}
          <div ref={end} />
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <form className="flex gap-2" onSubmit={send}>
          <textarea className="input h-12 min-h-12 flex-1 resize-y py-2.5" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe tu duda…" aria-label="Tu pregunta" maxLength={4000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
          <button className="btn btn-primary h-12" disabled={busy || !ready || !text.trim()} aria-label="Enviar"><Send size={16} /></button>
        </form>
      </section>
    </div>
  );
}
