"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Maximize2, MessageSquarePlus, Sparkles, X } from "lucide-react";
import { getAssistantChatAction, listAssistantChatsAction } from "@/app/assistant-actions";
import type { AssistantView } from "@/server/assistant/chat";
import { AssistantChat } from "./AssistantChat";

/** Panel lateral del asistente (disponible desde cualquier pantalla). Retoma la conversación de las últimas horas. */
export function AssistantDrawer({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<AssistantView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [key, setKey] = useState(0);
  const [convId, setConvId] = useState<string | null>(null);
  const reset = useRef(false); // si pulsa «Nueva conversación» antes de que cargue la anterior, no se recupera

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await listAssistantChatsAction();
        const last = list[0];
        if (last && Date.now() - new Date(last.updatedAt).getTime() < 12 * 3600_000) {
          const v = await getAssistantChatAction(last.id);
          if (alive && v && !reset.current) { setView(v); setConvId(v.id); }
        }
      } catch { /* sin conversación previa: se empieza una nueva */ }
      if (alive) setLoaded(true);
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <button aria-label="Cerrar" onClick={onClose} className="fixed inset-0 z-40 bg-black/25" />
      <aside aria-label="Asistente de IA" className="fixed inset-y-0 right-0 bottom-16 z-50 flex w-full flex-col bg-white shadow-2xl md:bottom-0 md:w-[440px]">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <span className="flex size-8 flex-none items-center justify-center rounded-[10px] bg-brand-soft text-indigo-700"><Sparkles size={18} aria-hidden /></span>
          <div className="min-w-0 flex-1"><div className="font-semibold">Asistente</div><div className="truncate text-xs text-muted">Consulta y cambia tus datos por ti</div></div>
          <button className="btn border-transparent px-2" onClick={() => { reset.current = true; setView(null); setConvId(null); setKey((k) => k + 1); }} aria-label="Nueva conversación" title="Nueva conversación"><MessageSquarePlus size={18} /></button>
          <Link className="btn border-transparent px-2" href={convId ? `/asistente?c=${convId}` : "/asistente"} onClick={onClose} aria-label="Abrir en pantalla completa" title="Pantalla completa"><Maximize2 size={17} /></Link>
          <button className="btn border-transparent px-2" onClick={onClose} aria-label="Cerrar asistente"><X size={18} /></button>
        </div>
        {loaded
          ? <AssistantChat key={key} initial={view} compact onConversation={setConvId} />
          : <div className="flex-1 p-5 text-sm text-muted" role="status">Cargando…</div>}
      </aside>
    </>
  );
}
