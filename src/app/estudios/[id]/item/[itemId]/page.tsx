import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUserId } from "@/lib/data";
import { Page } from "@/components/PageHeader";
import { StudyItemView } from "@/components/study/StudyItemView";
import type { QuizQuestion } from "@/server/study/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function StudyItemPage({ params }: { params: Promise<{ id: string; itemId: string }> }) {
  const { id, itemId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(itemId) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const userId = await getUserId();
  const [item] = await db.select().from(schema.studyItems).where(and(eq(schema.studyItems.id, itemId), eq(schema.studyItems.userId, userId)));
  if (!item || item.subjectId !== id) notFound();
  const [subject] = await db.select({ id: schema.subjects.id, name: schema.subjects.name }).from(schema.subjects).where(eq(schema.subjects.id, id));
  let content = item.content as Record<string, unknown>;
  // En el modo examen las respuestas no llegan al navegador hasta entregarlo.
  if (item.kind === "examen" && !item.result) {
    content = { questions: (content.questions as QuizQuestion[]).map((q) => ({ ...q, correctIndex: -2, answer: "", explanation: "", optionNotes: [] })) };
  }
  return (
    <Page>
      <StudyItemView subject={subject} item={{ id: item.id, kind: item.kind, title: item.title, params: item.params as Record<string, unknown>, content, result: item.result as never, score: item.score, sources: item.sources as never, topicIds: item.topicIds, createdAt: item.createdAt.toISOString() }} />
    </Page>
  );
}
