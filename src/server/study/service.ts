import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { addDays, isISODate, startOfWeek, todayISO } from "@/lib/dates";
import { getBacklog } from "@/lib/data";
import { applyPlan, createSeries, run, UserError, type CalResult } from "../calendar";
import { proposePlan } from "../planning";
import { deleteFile, loadFile, saveFile } from "../storage";
import { aiConnection, explainAiError } from "../ai/client";
import { chunkText, extractText, kindOf, MAX_BYTES, readWithAI } from "./extract";

/** Servicios de Estudios: asignaturas, temas, exámenes, horario de clases y material. Los usan la interfaz y el asistente. */

const { subjects, topics, examTopics, activities, categories, materials, materialChunks } = schema;
const fail = (error: string): CalResult => ({ ok: false, error });
const okMsg = (message: string, id?: string): CalResult => ({ ok: true, message, changeId: null, id, conflicts: [] });
const isoDate = z.string().refine(isISODate, "Fecha no válida.");
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color no válido.");
const name = (what: string) => z.string().trim().min(1, `Escribe el nombre ${what}.`).max(120, "El nombre es demasiado largo.");

export async function ownSubject(userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Asignatura no válida.");
  const [s] = await db.select().from(subjects).where(and(eq(subjects.id, id), eq(subjects.userId, userId)));
  if (!s) throw new UserError("No se ha encontrado la asignatura.");
  return s;
}

async function ownTopics(userId: string, subjectId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.select().from(topics).where(and(eq(topics.userId, userId), eq(topics.subjectId, subjectId), inArray(topics.id, ids)));
  if (rows.length !== new Set(ids).size) throw new UserError("Algún tema no es de esta asignatura.");
  return rows;
}

const catId = async (userId: string, key: string) =>
  (await db.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, key))))[0]?.id;

// ---------- Asignaturas ----------
export const subjectInput = z.object({ name: name("de la asignatura"), color, teacher: z.string().trim().max(120).nullable().default(null) });

export async function createSubject(userId: string, input: z.input<typeof subjectInput>, source = "usuario"): Promise<CalResult> {
  const p = subjectInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const dup = await rec.tx.select({ id: subjects.id }).from(subjects).where(and(eq(subjects.userId, userId), eq(subjects.name, p.data.name)));
    if (dup.length) throw new UserError(`Ya tienes una asignatura llamada «${p.data.name}».`);
    const [row] = await rec.tx.insert(subjects).values({ userId, name: p.data.name, color: p.data.color, teacher: p.data.teacher || null }).returning();
    rec.created("subjects", { id: row.id });
    return { summary: `Creada la asignatura «${row.name}»`, id: row.id, check: [] };
  });
}

export async function updateSubject(userId: string, id: string, input: Partial<z.input<typeof subjectInput>>, source = "usuario"): Promise<CalResult> {
  const p = subjectInput.partial().safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const s = await ownSubject(userId, id);
    await rec.before("subjects", { id });
    await rec.tx.update(subjects).set(Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined))).where(eq(subjects.id, id));
    return { summary: `Editada la asignatura «${p.data.name ?? s.name}»`, id, check: [] };
  });
}

/** Borra una asignatura con todo su contenido de estudio (temas, material, historial). La interfaz pide confirmación antes. */
export async function deleteSubject(userId: string, id: string): Promise<CalResult> {
  try {
    const s = await ownSubject(userId, id);
    const files = await db.select({ path: materials.storagePath }).from(materials).where(eq(materials.subjectId, id));
    await db.delete(subjects).where(eq(subjects.id, id));
    for (const f of files) if (f.path) await deleteFile(f.path).catch(() => {});
    return okMsg(`Eliminada la asignatura «${s.name}». Sus actividades del calendario se conservan sin asignatura.`);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

// ---------- Temas ----------
export async function createTopic(userId: string, subjectId: string, topicName: string, source = "usuario"): Promise<CalResult> {
  const p = name("del tema").safeParse(topicName);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    await ownSubject(userId, subjectId);
    const existing = await rec.tx.select({ id: topics.id }).from(topics).where(eq(topics.subjectId, subjectId));
    const [row] = await rec.tx.insert(topics).values({ userId, subjectId, name: p.data, sortOrder: existing.length }).returning();
    rec.created("topics", { id: row.id });
    return { summary: `Añadido el tema «${row.name}»`, id: row.id, check: [] };
  });
}

export async function updateTopic(userId: string, id: string, patch: { name?: string; notes?: string | null }, source = "usuario"): Promise<CalResult> {
  const p = z.object({ name: name("del tema").optional(), notes: z.string().trim().max(2000).nullable().optional() }).safeParse(patch);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const [t] = await rec.tx.select().from(topics).where(and(eq(topics.id, id), eq(topics.userId, userId)));
    if (!t) throw new UserError("No se ha encontrado el tema.");
    await rec.before("topics", { id });
    await rec.tx.update(topics).set(Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined))).where(eq(topics.id, id));
    return { summary: `Editado el tema «${p.data.name ?? t.name}»`, id, check: [] };
  });
}

/** Borra un tema. Su material se conserva (queda sin tema). Se puede deshacer. */
export async function deleteTopic(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    if (!z.uuid().safeParse(id).success) throw new UserError("Tema no válido.");
    const [t] = await rec.tx.select().from(topics).where(and(eq(topics.id, id), eq(topics.userId, userId)));
    if (!t) throw new UserError("No se ha encontrado el tema.");
    const links = await rec.tx.select().from(examTopics).where(eq(examTopics.topicId, id));
    for (const l of links) await rec.before("examTopics", { activityId: l.activityId, topicId: l.topicId });
    await rec.before("topics", { id });
    await rec.tx.update(materials).set({ topicId: null }).where(eq(materials.topicId, id));
    await rec.tx.delete(topics).where(eq(topics.id, id));
    return { summary: `Eliminado el tema «${t.name}» (su material se conserva)`, check: [] };
  });
}

// ---------- Exámenes ----------
export const examInput = z.object({
  subjectId: z.uuid("Asignatura no válida."),
  title: z.string().trim().max(200).optional(),
  date: isoDate,
  startMin: z.number().int().min(0).max(27 * 60).nullable().default(null),
  durationMin: z.number().int().min(5).max(8 * 60).default(60),
  topicIds: z.array(z.uuid()).max(100).default([]),
  notes: z.string().trim().max(2000).nullable().default(null),
});

/** Registra un examen: aparece en el calendario (categoría «Examen») con su temario. */
export async function createExam(userId: string, input: z.input<typeof examInput>, source = "usuario"): Promise<CalResult> {
  const p = examInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  const e = p.data;
  return run(userId, source, async (rec) => {
    const s = await ownSubject(userId, e.subjectId);
    await ownTopics(userId, e.subjectId, e.topicIds);
    const examCat = await catId(userId, "examen");
    if (!examCat) throw new UserError("Falta la categoría «Examen».");
    const [a] = await rec.tx.insert(activities).values({
      userId, title: e.title || `Examen de ${s.name}`, categoryId: examCat, subjectId: s.id, kind: "puntual",
      date: e.date, startMin: e.startMin, durationMin: e.durationMin, allDay: e.startMin == null, notes: e.notes,
    }).returning();
    rec.created("activities", { id: a.id });
    for (const t of e.topicIds) {
      await rec.tx.insert(examTopics).values({ activityId: a.id, topicId: t });
      rec.created("examTopics", { activityId: a.id, topicId: t });
    }
    return { summary: `Examen «${a.title}» añadido al calendario`, id: a.id, check: a.allDay ? [] : [{ key: a.id, date: a.date }] };
  });
}

export async function setExamTopics(userId: string, activityId: string, topicIds: string[], source = "usuario"): Promise<CalResult> {
  const ids = z.array(z.uuid()).max(100).safeParse(topicIds);
  if (!ids.success) return fail("Temas no válidos.");
  return run(userId, source, async (rec) => {
    const [a] = await rec.tx.select().from(activities).where(and(eq(activities.id, activityId), eq(activities.userId, userId)));
    if (!a || !a.subjectId) throw new UserError("No se ha encontrado el examen.");
    await ownTopics(userId, a.subjectId, ids.data);
    const cur = await rec.tx.select().from(examTopics).where(eq(examTopics.activityId, activityId));
    for (const c of cur.filter((c) => !ids.data.includes(c.topicId))) {
      await rec.before("examTopics", { activityId, topicId: c.topicId });
      await rec.tx.delete(examTopics).where(and(eq(examTopics.activityId, activityId), eq(examTopics.topicId, c.topicId)));
    }
    for (const t of ids.data.filter((t) => !cur.some((c) => c.topicId === t))) {
      await rec.tx.insert(examTopics).values({ activityId, topicId: t });
      rec.created("examTopics", { activityId, topicId: t });
    }
    return { summary: `Temario de «${a.title}» actualizado`, check: [] };
  });
}

/**
 * Distribuye el estudio de un examen: crea bloques de estudio (uno por tema, repartiendo las horas) con fecha límite
 * el día anterior al examen y los coloca en tus huecos libres con el planificador. Lo que no cabe queda en «Por planificar».
 */
export async function planExamStudy(userId: string, activityId: string, hours: number, blockMin = 60, source = "usuario"): Promise<CalResult> {
  const p = z.object({ hours: z.number().min(0.5, "Indica al menos media hora.").max(80, "Demasiadas horas."), blockMin: z.number().int().min(30).max(180) }).safeParse({ hours, blockMin });
  if (!p.success) return fail(p.error.issues[0].message);
  const [exam] = await db.select().from(activities).where(and(eq(activities.id, activityId), eq(activities.userId, userId)));
  if (!exam || !exam.subjectId || !exam.date) return fail("No se ha encontrado el examen.");
  const today = todayISO();
  const due = addDays(exam.date, -1);
  if (due < today) return fail("El examen es hoy o ya ha pasado: no queda tiempo para repartir el estudio.");
  const [subj] = await db.select().from(subjects).where(eq(subjects.id, exam.subjectId));
  const tps = await db.select({ name: topics.name }).from(topics).innerJoin(examTopics, eq(examTopics.topicId, topics.id))
    .where(eq(examTopics.activityId, activityId)).orderBy(asc(topics.sortOrder));
  const studyCat = await catId(userId, "estudio");
  if (!studyCat) return fail("Falta la categoría «Estudio».");
  const total = Math.round(p.data.hours * 60);
  const n = Math.max(1, Math.ceil(total / p.data.blockMin));
  let fresh = new Set<string>();
  const created = await run(userId, source, async (rec) => {
    const rows = await rec.tx.insert(activities).values(Array.from({ length: n }, (_, i) => ({
      userId, categoryId: studyCat, subjectId: exam.subjectId, kind: "planificable" as const, dueDate: due, priority: "alta" as const,
      durationMin: i === n - 1 ? Math.max(15, Math.ceil((total - p.data.blockMin * (n - 1)) / 15) * 15) : p.data.blockMin,
      title: `${subj.name} · ${tps.length ? tps[i % tps.length].name : "Repaso"}`,
      notes: `Preparación de «${exam.title}» (${exam.date}).`,
    }))).returning({ id: activities.id });
    for (const r of rows) rec.created("activities", { id: r.id });
    fresh = new Set(rows.map((r) => r.id));
    return { summary: `Creados ${rows.length} bloques de estudio para «${exam.title}»`, check: [] };
  });
  if (!created.ok) return created;
  // Colocación automática semana a semana hasta el examen, solo con los bloques nuevos.
  let placed = 0;
  for (let w = startOfWeek(today); w <= startOfWeek(due); w = addDays(w, 7)) {
    const backlog = await getBacklog(userId);
    const pending = backlog.filter((b) => fresh.has(b.id));
    if (!pending.length) break;
    const prop = await proposePlan(userId, w, "pendientes", backlog.filter((b) => !fresh.has(b.id)).map((b) => b.id));
    if (!prop.ok) continue;
    const pl = prop.result.placements.filter((x) => fresh.has(x.itemId) && x.date <= due);
    if (!pl.length) continue;
    const r = await applyPlan(userId, pl.map((x) => ({ activityId: x.itemId, date: x.date, startMin: x.startMin, durationMin: x.durationMin })), source);
    if (r.ok) placed += pl.length;
  }
  const left = n - placed;
  return {
    ok: true, changeId: created.changeId, conflicts: [],
    message: `Creados ${n} bloques de estudio para «${exam.title}». ${placed ? `${placed} colocados en tus huecos libres antes del examen.` : ""}${left ? ` ${left} quedan en «Por planificar» (no había hueco suficiente).` : ""}`.trim(),
  };
}

// ---------- Horario de clases ----------
export async function addClassSlot(userId: string, subjectId: string, slot: { weekdays: number[]; startMin: number; durationMin: number; startsOn: string; endsOn?: string | null }, source = "usuario"): Promise<CalResult> {
  let s;
  try { s = await ownSubject(userId, subjectId); } catch (e) { if (e instanceof UserError) return fail(e.message); throw e; }
  const school = await catId(userId, "colegio");
  if (!school) return fail("Falta la categoría «Colegio».");
  return createSeries(userId, { title: s.name, categoryId: school, subjectId, weekdays: slot.weekdays, startMin: slot.startMin, durationMin: slot.durationMin, startsOn: slot.startsOn, endsOn: slot.endsOn ?? null, locked: true }, source);
}

// ---------- Material ----------
export async function addMaterial(userId: string, input: { subjectId: string; topicId: string | null; title: string; fileName: string; mimeType: string; bytes: Uint8Array }): Promise<CalResult> {
  try {
    await ownSubject(userId, input.subjectId);
    if (input.topicId) await ownTopics(userId, input.subjectId, [input.topicId]);
    const k = kindOf(input.mimeType, input.fileName);
    if (!k) return fail("Ese tipo de archivo no se puede usar. Sube un PDF, un Word (.docx), un texto (.txt, .md) o una imagen (JPG, PNG, WebP).");
    if (input.bytes.byteLength > MAX_BYTES) return fail("El archivo pesa más de 4 MB. Divídelo o comprímelo (las fotos se reducen solas al subirlas).");
    if (!input.bytes.byteLength) return fail("El archivo está vacío.");
    const title = (input.title.trim() || input.fileName.replace(/\.[^.]+$/, "")).slice(0, 200);
    const id = randomUUID();
    const ext = input.fileName.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1];
    const key = `${userId}/${id}${ext ? "." + ext : ""}`;
    await saveFile(key, input.bytes, k.mime);
    const ex = await extractText(input.bytes, k.kind);
    await db.insert(materials).values({
      id, userId, subjectId: input.subjectId, topicId: input.topicId, title, kind: k.kind, mimeType: k.mime, sizeBytes: input.bytes.byteLength,
      storagePath: key, textStatus: ex.status, textChars: ex.text.length, pages: ex.pages, error: ex.error ?? null,
    });
    if (ex.status === "listo") await saveChunks(userId, id, ex.text);
    // Fotos y PDF escaneados: se intenta leerlos ya con la IA; si no está activada, quedan pendientes.
    if (ex.status === "pendiente") {
      const r = await readMaterialWithAI(userId, id);
      if (r.ok) return okMsg(`Material «${title}» subido y leído con la IA.`, id);
      return okMsg(`Material «${title}» subido. Para usar su contenido falta leerlo con la IA: ${r.error}`, id);
    }
    if (ex.status === "error") return okMsg(`Material «${title}» guardado, pero no se ha podido leer su texto: ${ex.error}`, id);
    if (ex.status === "sin_texto") return okMsg(`Material «${title}» guardado, pero no contiene texto.`, id);
    return okMsg(`Material «${title}» subido (${ex.text.length.toLocaleString("es-ES")} caracteres de texto${ex.pages ? `, ${ex.pages} páginas` : ""}).`, id);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

/** Texto pegado directamente (apuntes copiados, enunciados…). */
export async function addTextMaterial(userId: string, input: { subjectId: string; topicId: string | null; title: string; text: string }): Promise<CalResult> {
  const p = z.object({ title: z.string().trim().min(1, "Pon un título.").max(200), text: z.string().trim().min(1, "Pega algo de texto.").max(500_000, "El texto es demasiado largo.") }).safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  try {
    await ownSubject(userId, input.subjectId);
    if (input.topicId) await ownTopics(userId, input.subjectId, [input.topicId]);
    const [row] = await db.insert(materials).values({
      userId, subjectId: input.subjectId, topicId: input.topicId, title: p.data.title, kind: "texto", mimeType: "text/plain",
      sizeBytes: Buffer.byteLength(p.data.text), textStatus: "listo", textChars: p.data.text.length,
    }).returning();
    await saveChunks(userId, row.id, p.data.text);
    return okMsg(`Apuntes «${row.title}» guardados.`, row.id);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

async function saveChunks(userId: string, materialId: string, text: string) {
  await db.delete(materialChunks).where(eq(materialChunks.materialId, materialId));
  const chunks = chunkText(text);
  for (let i = 0; i < chunks.length; i += 200) {
    await db.insert(materialChunks).values(chunks.slice(i, i + 200).map((content, j) => ({ userId, materialId, idx: i + j, content })));
  }
}

async function ownMaterial(userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Material no válido.");
  const [m] = await db.select().from(materials).where(and(eq(materials.id, id), eq(materials.userId, userId)));
  if (!m) throw new UserError("No se ha encontrado el material.");
  return m;
}

/** Lee con la IA una foto o un PDF escaneado que quedó pendiente. */
export async function readMaterialWithAI(userId: string, id: string): Promise<CalResult> {
  try {
    const m = await ownMaterial(userId, id);
    if (!m.storagePath) return fail("Este material no tiene archivo que leer.");
    const pref = (await db.select({ aiModel: schema.preferences.aiModel }).from(schema.preferences).where(eq(schema.preferences.userId, userId)))[0];
    let text: string;
    try {
      const conn = await aiConnection(pref?.aiModel);
      text = await readWithAI(conn, await loadFile(m.storagePath), m.mimeType);
    } catch (e) {
      return fail(explainAiError(e));
    }
    if (!text.trim()) {
      await db.update(materials).set({ textStatus: "sin_texto" }).where(eq(materials.id, id));
      return fail("La IA no ha encontrado texto en este material.");
    }
    await db.update(materials).set({ textStatus: "listo", textChars: text.length, error: null }).where(eq(materials.id, id));
    await saveChunks(userId, id, text);
    return okMsg(`«${m.title}» leído con la IA.`, id);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

export async function updateMaterial(userId: string, id: string, patch: { title?: string; topicId?: string | null }): Promise<CalResult> {
  try {
    const m = await ownMaterial(userId, id);
    if (patch.topicId) await ownTopics(userId, m.subjectId, [patch.topicId]);
    const title = patch.title?.trim();
    if (patch.title !== undefined && !title) return fail("Pon un título.");
    await db.update(materials).set({ ...(title ? { title: title.slice(0, 200) } : {}), ...(patch.topicId !== undefined ? { topicId: patch.topicId } : {}) }).where(eq(materials.id, id));
    return okMsg("Material actualizado.");
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

/** Borra un material y su archivo (la interfaz pide confirmación). */
export async function deleteMaterial(userId: string, id: string): Promise<CalResult> {
  try {
    const m = await ownMaterial(userId, id);
    await db.delete(materials).where(eq(materials.id, id));
    if (m.storagePath) await deleteFile(m.storagePath).catch((e) => console.error(e));
    return okMsg(`Eliminado «${m.title}».`);
  } catch (e) {
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

export async function materialFile(userId: string, id: string) {
  const m = await ownMaterial(userId, id);
  if (!m.storagePath) throw new UserError("Este material no tiene archivo.");
  return { bytes: await loadFile(m.storagePath), mime: m.mimeType, title: m.title };
}
