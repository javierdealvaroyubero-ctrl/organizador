import { getUserId } from "@/lib/data";
import { getAssistantChat, listAssistantChats } from "@/server/assistant/chat";
import { Page, PageHeader } from "@/components/PageHeader";
import { AssistantPage } from "@/components/assistant/AssistantPage";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // la IA puede tardar al encadenar varias consultas

export default async function AsistentePage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const userId = await getUserId();
  const [chats, chat] = await Promise.all([listAssistantChats(userId), c ? getAssistantChat(userId, c) : null]);
  return (
    <Page>
      <PageHeader title="Asistente" subtitle="Pídeselo con tus palabras: consulta tus datos y hace los cambios" />
      <AssistantPage chats={chats.map((x) => ({ id: x.id, title: x.title, updatedAt: x.updatedAt.toISOString() }))} chat={chat} />
    </Page>
  );
}
