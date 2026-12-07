import { notFound } from "next/navigation";
import { getUserId } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { getSubjectDetail } from "@/lib/study-data";
import { getMistakes } from "@/server/study/tools";
import { getStudyChat, listStudyChats } from "@/server/study/chat";
import { Page } from "@/components/PageHeader";
import { SubjectApp } from "@/components/study/SubjectApp";
import { TABS, type Tab } from "@/lib/study-tabs";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // las herramientas de IA pueden tardar

export default async function SubjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; chat?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const userId = await getUserId();
  const today = todayISO();
  const data = await getSubjectDetail(userId, id, today);
  if (!data) notFound();
  const tab: Tab = TABS.some((t) => t.id === sp.tab) ? (sp.tab as Tab) : "resumen";
  const [mistakes, chats, chat] = await Promise.all([
    tab === "ia" ? getMistakes(userId, id) : Promise.resolve([]),
    tab === "chat" ? listStudyChats(userId, id) : Promise.resolve([]),
    tab === "chat" && sp.chat ? getStudyChat(userId, sp.chat) : Promise.resolve(null),
  ]);
  return (
    <Page>
      <SubjectApp tab={tab} today={today} data={JSON.parse(JSON.stringify(data))} mistakes={JSON.parse(JSON.stringify(mistakes))} chats={JSON.parse(JSON.stringify(chats))} chat={chat} />
    </Page>
  );
}
