"use server";

import type { CalResult } from "@/server/calendar";
import {
  addClassSlot, addTextMaterial, createExam, createSubject, createTopic, deleteMaterial, deleteSubject, deleteTopic,
  planExamStudy, readMaterialWithAI, setExamTopics, updateMaterial, updateSubject, updateTopic,
} from "@/server/study/service";
import {
  correctAnswer, deleteStudyItem, explainConcept, makeQuiz, similarExercises, submitAnswers, summarize, type ToolResult,
} from "@/server/study/tools";
import { deleteStudyChat, studyChat, type ChatView } from "@/server/study/chat";
import { guard } from "./guard";

/**
 * Acciones de Estudios para la interfaz: solo llaman a los servicios, que lo validan todo.
 * Las herramientas de IA no refrescan la pantalla: al terminar se navega al resultado, que se carga de nuevo
 * (refrescar y navegar a la vez a veces dejaba la navegación en espera).
 */
type In<F> = F extends (u: string, ...a: infer A) => unknown ? A : never;

export async function createSubjectAction(...a: In<typeof createSubject>): Promise<CalResult> { return guard((u) => createSubject(u, ...a)); }
export async function updateSubjectAction(...a: In<typeof updateSubject>): Promise<CalResult> { return guard((u) => updateSubject(u, ...a)); }
export async function deleteSubjectAction(id: string): Promise<CalResult> { return guard((u) => deleteSubject(u, id)); }
export async function createTopicAction(subjectId: string, name: string): Promise<CalResult> { return guard((u) => createTopic(u, subjectId, name)); }
export async function updateTopicAction(id: string, patch: { name?: string; notes?: string | null }): Promise<CalResult> { return guard((u) => updateTopic(u, id, patch)); }
export async function deleteTopicAction(id: string): Promise<CalResult> { return guard((u) => deleteTopic(u, id)); }
export async function createExamAction(...a: In<typeof createExam>): Promise<CalResult> { return guard((u) => createExam(u, ...a)); }
export async function setExamTopicsAction(activityId: string, topicIds: string[]): Promise<CalResult> { return guard((u) => setExamTopics(u, activityId, topicIds)); }
export async function planExamStudyAction(activityId: string, hours: number, blockMin: number): Promise<CalResult> { return guard((u) => planExamStudy(u, activityId, Number(hours), Number(blockMin))); }
export async function addClassSlotAction(...a: In<typeof addClassSlot>): Promise<CalResult> { return guard((u) => addClassSlot(u, ...a)); }
export async function addTextMaterialAction(...a: In<typeof addTextMaterial>): Promise<CalResult> { return guard((u) => addTextMaterial(u, ...a)); }
export async function readMaterialAction(id: string): Promise<CalResult> { return guard((u) => readMaterialWithAI(u, id)); }
export async function updateMaterialAction(id: string, patch: { title?: string; topicId?: string | null }): Promise<CalResult> { return guard((u) => updateMaterial(u, id, patch)); }
export async function deleteMaterialAction(id: string): Promise<CalResult> { return guard((u) => deleteMaterial(u, id)); }

export async function summarizeAction(...a: In<typeof summarize>): Promise<ToolResult> { return guard((u) => summarize(u, ...a), false); }
export async function makeQuizAction(...a: In<typeof makeQuiz>): Promise<ToolResult> { return guard((u) => makeQuiz(u, ...a), false); }
export async function exercisesAction(...a: In<typeof similarExercises>): Promise<ToolResult> { return guard((u) => similarExercises(u, ...a), false); }
export async function explainAction(...a: In<typeof explainConcept>): Promise<ToolResult> { return guard((u) => explainConcept(u, ...a), false); }
export async function correctAction(...a: In<typeof correctAnswer>): Promise<ToolResult> { return guard((u) => correctAnswer(u, ...a), false); }
export async function submitAnswersAction(itemId: string, answers: (number | string | null)[]): Promise<ToolResult> { return guard((u) => submitAnswers(u, itemId, answers)); }
export async function deleteStudyItemAction(id: string): Promise<ToolResult> { return guard((u) => deleteStudyItem(u, id)); }
export async function studyChatAction(input: { subjectId: string; conversationId?: string | null; message: string }): Promise<{ ok: true; chat: ChatView } | { ok: false; error: string }> {
  return guard((u) => studyChat(u, input), false);
}
export async function deleteStudyChatAction(id: string) { return guard((u) => deleteStudyChat(u, id)); }
