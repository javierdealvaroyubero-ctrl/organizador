import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Server } from "node:http";
import { closeDb, db, schema } from "@/db";
import { getBacklog, getUserId } from "@/lib/data";
import { getExams } from "@/lib/study-data";
import { startFakeAI } from "../../../e2e/fake-ai.mjs";
import { undoChange } from "../changes";
import { materialContext } from "./context";
import { chunkText } from "./extract";
import { addMaterial, addTextMaterial, createExam, createSubject, createTopic, deleteTopic, planExamStudy } from "./service";
import { getMistakes, makeQuiz, submitAnswers, summarize, type QuizQuestion } from "./tools";
import { studyChat } from "./chat";

let userId = "";
let ai: Server;
function ok<T extends { ok: boolean }>(r: T) {
  if (!r.ok) throw new Error((r as unknown as { error: string }).error);
  return r as Extract<T, { ok: true }>;
}

beforeAll(async () => {
  userId = await getUserId();
  ai = await startFakeAI(3198);
  process.env.AI_FAKE_URL = "http://localhost:3198";
  process.env.UPLOAD_DIR = "/tmp/organizador-pruebas-materiales";
});
afterAll(async () => { ai.close(); await closeDb(); });

describe("material y búsqueda", () => {
  it("divide el texto en fragmentos sin cortar párrafos y busca por relevancia en español", async () => {
    const parts = chunkText(Array.from({ length: 30 }, (_, i) => `Párrafo ${i}. ${"texto ".repeat(40)}`).join("\n\n"), 800);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.every((p) => p.length <= 800)).toBe(true);

    const s = ok(await createSubject(userId, { name: "Biología prueba", color: "#16A34A" }));
    ok(await addTextMaterial(userId, { subjectId: s.id!, topicId: null, title: "Célula", text: "La mitocondria produce energía para la célula mediante la respiración celular." }));
    ok(await addTextMaterial(userId, { subjectId: s.id!, topicId: null, title: "Plantas", text: "Las plantas realizan la fotosíntesis en los cloroplastos." }));
    const ctx = await materialContext(userId, { subjectId: s.id!, query: "¿Qué hacen los cloroplastos?", maxChars: 70 });
    expect(ctx.sources[0].title).toBe("Plantas");
    expect(ctx.text).toContain('<fragmento id="F1"');
  });

  it("rechaza archivos no admitidos y extrae el texto de un .txt", async () => {
    const s = ok(await createSubject(userId, { name: "Física prueba", color: "#7C3AED" }));
    const bad = await addMaterial(userId, { subjectId: s.id!, topicId: null, title: "", fileName: "virus.exe", mimeType: "application/x-msdownload", bytes: new Uint8Array([1, 2]) });
    expect(bad.ok).toBe(false);
    const r = ok(await addMaterial(userId, { subjectId: s.id!, topicId: null, title: "", fileName: "leyes.txt", mimeType: "text/plain", bytes: new TextEncoder().encode("Primera ley de Newton: inercia.") }));
    const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, r.id!));
    expect(m.title).toBe("leyes");
    expect(m.textStatus).toBe("listo");
    // Una imagen se lee con la IA (aquí, la IA falsa)
    const img = ok(await addMaterial(userId, { subjectId: s.id!, topicId: null, title: "Foto", fileName: "foto.png", mimeType: "image/png", bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) }));
    expect(img.message).toContain("leído con la IA");
  });
});

describe("exámenes y temas", () => {
  it("un examen va al calendario con su temario y se puede repartir el estudio antes de la fecha", async () => {
    const s = ok(await createSubject(userId, { name: "Química prueba", color: "#0D9488" }));
    const t1 = ok(await createTopic(userId, s.id!, "Átomos"));
    const t2 = ok(await createTopic(userId, s.id!, "Enlaces"));
    const exam = ok(await createExam(userId, { subjectId: s.id!, date: "2099-06-20", startMin: 540, topicIds: [t1.id!, t2.id!] }));
    const [e] = await getExams(userId, { subjectId: s.id! });
    expect(e.title).toBe("Examen de Química prueba");
    expect(e.topics.map((t) => t.name).sort()).toEqual(["Enlaces", "Átomos"].sort());
    const plan = ok(await planExamStudy(userId, exam.id!, 3, 60));
    expect(plan.message).toContain("Creados 3 bloques");
    const blocks = await db.select().from(schema.activities).where(eq(schema.activities.subjectId, s.id!));
    const study = blocks.filter((b) => b.kind === "planificable");
    expect(study).toHaveLength(3);
    expect(study.every((b) => b.dueDate === "2099-06-19")).toBe(true);
    expect(study.map((b) => b.title)).toContain("Química prueba · Átomos");
    // Lo que no se coloca queda en «Por planificar»; deshacer quita los bloques
    expect((await getBacklog(userId)).filter((b) => b.subjectId === s.id).length).toBeLessThanOrEqual(3);

    const del = ok(await deleteTopic(userId, t1.id!));
    expect((await getExams(userId, { subjectId: s.id! }))[0].topics).toHaveLength(1);
    ok(await undoChange(userId, del.changeId!));
    expect((await getExams(userId, { subjectId: s.id! }))[0].topics).toHaveLength(2);
  });
});

describe("herramientas de IA (con la IA falsa)", () => {
  it("sin material avisa de que hay que subirlo; con material genera, corrige y guarda los errores", async () => {
    const s = ok(await createSubject(userId, { name: "Historia prueba", color: "#A16207" }));
    const empty = await summarize(userId, { subjectId: s.id! });
    expect(empty.ok).toBe(false);
    ok(await addTextMaterial(userId, { subjectId: s.id!, topicId: null, title: "Reconquista", text: "La Reconquista terminó en 1492 con la toma de Granada." }));
    const sum = ok(await summarize(userId, { subjectId: s.id!, length: "breve" }));
    const [item] = await db.select().from(schema.studyItems).where(eq(schema.studyItems.id, sum.id));
    expect((item.content as { markdown: string }).markdown).toContain("[F1]");

    const quiz = ok(await makeQuiz(userId, { subjectId: s.id!, n: 3, types: ["test"], mode: "examen" }));
    const [q] = await db.select().from(schema.studyItems).where(eq(schema.studyItems.id, quiz.id));
    const qs = (q.content as { questions: QuizQuestion[] }).questions;
    expect(qs).toHaveLength(3);
    ok(await submitAnswers(userId, quiz.id, [0, 1, null])); // 1 bien, 1 mal, 1 sin responder
    const [graded] = await db.select().from(schema.studyItems).where(eq(schema.studyItems.id, quiz.id));
    expect(Number(graded.score)).toBeCloseTo(3.3, 1);
    expect((await submitAnswers(userId, quiz.id, [0, 0, 0])).ok).toBe(false); // no se corrige dos veces
    expect((await getMistakes(userId, s.id!)).length).toBe(2);
  });

  it("el chat responde con el material y guarda la conversación", async () => {
    const s = ok(await createSubject(userId, { name: "Lengua prueba", color: "#EA580C" }));
    ok(await addTextMaterial(userId, { subjectId: s.id!, topicId: null, title: "Sintaxis", text: "El sujeto concuerda con el verbo en número y persona." }));
    const r = ok(await studyChat(userId, { subjectId: s.id!, message: "¿Con qué concuerda el sujeto?" }));
    expect(r.chat.messages).toHaveLength(2);
    expect(r.chat.messages[1].sources?.[0].title).toBe("Sintaxis");
    const r2 = ok(await studyChat(userId, { subjectId: s.id!, conversationId: r.chat.id, message: "¿Y en género?" }));
    expect(r2.chat.messages).toHaveLength(4);
  });
});
