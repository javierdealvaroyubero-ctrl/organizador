"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { deleteAssistantChatAction } from "@/app/assistant-actions";
import type { AssistantView } from "@/server/assistant/chat";
import { AssistantChat } from "./AssistantChat";

type ChatSummary = { id: string; title: string; updatedAt: string };

/** Pantalla completa del asistente: conversaciones anteriores y el chat. */
export function AssistantPage({ chats, chat }: { chats: ChatSummary[]; chat: AssistantView | null }) {
  const router = useRouter();
  return (
    <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="card flex flex-col gap-2 self-start" aria-label="Conversaciones">
        <Link href="/asistente" className="btn btn-primary"><MessageSquarePlus size={15} aria-hidden />Nueva conversación</Link>
        {chats.length > 0 && <div className="mt-1 text-xs font-semibold text-muted">Anteriores</div>}
        <div className="flex max-h-[30dvh] flex-col gap-0.5 overflow-y-auto lg:max-h-[60dvh]">
          {chats.map((c) => (
            <div key={c.id} className="flex items-center gap-1">
              <Link href={`/asistente?c=${c.id}`} className={clsx("min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-sm", chat?.id === c.id ? "bg-brand-soft font-medium" : "hover:bg-[#f4f4f7]")}>{c.title}</Link>
              <button className="btn h-7 border-transparent px-1.5" aria-label={`Borrar «${c.title}»`} onClick={async () => {
                if (!window.confirm(`¿Borrar la conversación «${c.title}»? Los cambios que hizo el asistente se quedan.`)) return;
                await deleteAssistantChatAction(c.id);
                router.replace(chat?.id === c.id ? "/asistente" : `/asistente${chat ? `?c=${chat.id}` : ""}`);
                router.refresh();
              }}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </aside>
      <section className="card flex h-[calc(100dvh-14rem)] min-h-[420px] flex-col" aria-label="Chat con el asistente">
        <AssistantChat key={chat?.id ?? "nueva"} initial={chat}
          onConversation={(id) => { if (id !== chat?.id) router.replace(`/asistente?c=${id}`, { scroll: false }); }} />
      </section>
    </div>
  );
}
