"use server";

import type { CalResult } from "@/server/calendar";
import {
  assistantChat, cancelAction, confirmAction, deleteAssistantChat, getAssistantChat, listAssistantChats,
  type AssistantView, type ChatResponse,
} from "@/server/assistant/chat";
import { getUserId } from "@/lib/data";
import { guard } from "./guard";

/** Acciones del asistente para la interfaz. La IA solo actúa a través de las herramientas controladas del servidor. */

export async function assistantChatAction(input: { conversationId?: string | null; message: string }): Promise<ChatResponse> {
  // Se refresca la pantalla solo si la IA ha cambiado algo.
  return guard(async (u) => {
    const r = await assistantChat(u, input);
    if (r.ok && r.changed) (await import("next/cache")).revalidatePath("/", "layout");
    return r;
  }, false);
}
export async function confirmAssistantAction(actionId: string): Promise<CalResult> { return guard((u) => confirmAction(u, actionId)); }
export async function cancelAssistantAction(actionId: string) { return guard((u) => cancelAction(u, actionId), false); }
export async function listAssistantChatsAction() {
  const u = await getUserId();
  return (await listAssistantChats(u)).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString() }));
}
export async function getAssistantChatAction(id: string): Promise<AssistantView | null> { return getAssistantChat(await getUserId(), id); }
export async function deleteAssistantChatAction(id: string) { return guard((u) => deleteAssistantChat(u, id), false); }
