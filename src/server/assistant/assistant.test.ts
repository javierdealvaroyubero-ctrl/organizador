import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Server } from "node:http";
import { closeDb, db, schema } from "@/db";
import { getCategories, getOccurrences, getTasks, getUserId } from "@/lib/data";
import { addDays, startOfWeek, todayISO, weekday } from "@/lib/dates";
import { startFakeAI } from "../../../e2e/fake-ai.mjs";
import { createSeries } from "../calendar";
import { undoChange } from "../changes";
import { createTask } from "../tasks";
import { assistantChat, cancelAction, confirmAction } from "./chat";
import { runTool, TOOL_DEFS } from "./tools";

let userId = "";
let ai: Server;
function ok<T extends { ok: boolean }>(r: T) {
  if (!r.ok) throw new Error((r as unknown as { error: string }).error);
  return r as Extract<T, { ok: true }>;
}
const lastEvents = (r: Awaited<ReturnType<typeof assistantChat>>) => {
  const chat = ok(r).chat;
  return chat.messages[chat.messages.length - 1].events;
};

beforeAll(async () => {
  userId = await getUserId();
  ai = await startFakeAI(3197);
  process.env.AI_FAKE_URL = "http://localhost:3197";
});
afterAll(async () => { ai.close(); await closeDb(); });

describe("herramientas del asistente", () => {
  it("todas tienen un esquema de entrada válido y un nombre único", () => {
    expect(new Set(TOOL_DEFS.map((t) => t.name)).size).toBe(TOOL_DEFS.length);
    for (const t of TOOL_DEFS) {
      expect(t.input_schema.type).toBe("object");
      expect(t.description?.length).toBeGreaterThan(20);
    }
  });

  it("consulta la agenda con ids y rechaza datos no válidos o ajenos", async () => {
    const [conv] = await db.insert(schema.conversations).values({ userId, scope: "asistente", title: "prueba", messages: [] }).returning();
    const ctx = { userId, conversationId: conv.id, today: todayISO() };
    const cats = await getCategories(userId);
    const day = addDays(todayISO(), 40);
    const t = ok(await createTask(userId, { title: "Tarea visible en la agenda", dueDate: day }));
    const agenda = await runTool(ctx, "consultar_agenda", { desde: day, hasta: day });
    expect(agenda.isError).toBeFalsy();
    expect(agenda.text).toContain("Tarea visible en la agenda");
    expect(agenda.text).toContain(t.id!);

    expect((await runTool(ctx, "consultar_agenda", { desde: "mañana" })).isError).toBe(true);
    expect((await runTool(ctx, "mover_actividad", { id: "no-existe", hora: "10:00" })).isError).toBe(true);
    expect((await runTool(ctx, "crear_actividad", { titulo: "X", categoria: "categoría inventada", fecha: day, hora: "10:00" })).text).toMatch(/No encuentro la categoría/);
    expect((await runTool(ctx, "herramienta_inventada", {})).isError).toBe(true);

    // Una tarea de otra cuenta no se puede tocar aunque se conozca su id.
    const [other] = await db.insert(schema.users).values({ authId: null }).returning();
    const [foreign] = await db.insert(schema.tasks).values({ userId: other.id, title: "Ajena", priority: "media" }).returning();
    const r = await runTool(ctx, "eliminar_tarea", { id: foreign.id });
    expect(r.isError).toBe(true);
    expect((await db.select().from(schema.tasks).where(eq(schema.tasks.id, foreign.id))).length).toBe(1);
    await db.delete(schema.users).where(eq(schema.users.id, other.id));
    expect(cats.length).toBeGreaterThan(0);
  });

  it("los cambios corrientes se hacen al momento y se pueden deshacer", async () => {
    const r = await assistantChat(userId, { message: "Apunta una tarea: comprar pilas del asistente" });
    const [ev] = lastEvents(r);
    expect(ev.type).toBe("cambio");
    const task = (await getTasks(userId)).find((t) => t.title === "comprar pilas del asistente");
    expect(task).toBeTruthy();
    const change = ev.type === "cambio" ? ev.changeId! : "";
    const [log] = await db.select().from(schema.changeLog).where(eq(schema.changeLog.id, change));
    expect(log.source).toBe("asistente");
    ok(await undoChange(userId, change));
    expect((await getTasks(userId)).some((t) => t.title === "comprar pilas del asistente")).toBe(false);
    // La conversación muestra el cambio como deshecho y el siguiente mensaje se lo cuenta a la IA.
    const chat = ok(r).chat;
    const r2 = await assistantChat(userId, { conversationId: chat.id, message: "¿Qué tengo hoy?" });
    expect(ok(r2).chat.messages[1].events[0]).toMatchObject({ type: "cambio", undone: true });
    const [row] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, chat.id));
    const userMsgs = (row.messages as { role: string; content: unknown; display?: string }[]).filter((m) => m.role === "user" && m.display);
    expect(String(userMsgs[1].content)).toContain("DESHIZO");
  });
});

describe("acciones que necesitan confirmación", () => {
  it("borrar una tarea no se hace hasta confirmar, y cancelar no cambia nada", async () => {
    ok(await createTask(userId, { title: "tarea para borrar con el asistente" }));
    const r = await assistantChat(userId, { message: "Borra la tarea: tarea para borrar con el asistente" });
    const [ev] = lastEvents(r);
    expect(ev).toMatchObject({ type: "confirmar", status: "pendiente" });
    expect((await getTasks(userId)).some((t) => t.title === "tarea para borrar con el asistente")).toBe(true);
    const actionId = ev.type === "confirmar" ? ev.actionId : "";

    ok(await cancelAction(userId, actionId));
    expect((await getTasks(userId)).some((t) => t.title === "tarea para borrar con el asistente")).toBe(true);
    expect((await confirmAction(userId, actionId)).ok).toBe(false); // ya no está pendiente

    const r2 = await assistantChat(userId, { conversationId: ok(r).chat.id, message: "Borra la tarea: tarea para borrar con el asistente" });
    const ev2 = lastEvents(r2)[0];
    const id2 = ev2.type === "confirmar" ? ev2.actionId : "";
    const done = ok(await confirmAction(userId, id2));
    expect(done.message).toContain("tarea para borrar con el asistente");
    expect((await getTasks(userId)).some((t) => t.title === "tarea para borrar con el asistente")).toBe(false);
    expect((await confirmAction(userId, id2)).ok).toBe(false); // un doble clic no lo repite
    // Se puede deshacer como cualquier otro cambio.
    ok(await undoChange(userId, done.changeId!));
    expect((await getTasks(userId)).some((t) => t.title === "tarea para borrar con el asistente")).toBe(true);
  });

  it("marcar festivo dice cuántas clases se cancelarán y solo las cancela al confirmar", async () => {
    const cats = await getCategories(userId);
    const school = cats.find((c) => c.key === "colegio")!.id;
    const monday = addDays(startOfWeek(todayISO()), 7 * 30);
    ok(await createSeries(userId, { title: "Clase de prueba festivo A", categoryId: school, weekdays: [0], startMin: 9 * 60, durationMin: 55, startsOn: addDays(monday, -14), locked: true }));
    ok(await createSeries(userId, { title: "Clase de prueba festivo B", categoryId: school, weekdays: [0], startMin: 10 * 60, durationMin: 55, startsOn: addDays(monday, -14), locked: true }));
    expect(weekday(monday)).toBe(0);
    const before = (await getOccurrences(userId, monday, monday)).filter((o) => o.title.startsWith("Clase de prueba festivo"));
    expect(before.length).toBe(2);

    const r = await assistantChat(userId, { message: `El ${monday} es festivo` });
    const [ev] = lastEvents(r);
    expect(ev.type).toBe("confirmar");
    expect(ev.summary).toMatch(/festivo.*se cancelarán \d+ clases solo ese día/);
    expect((await getOccurrences(userId, monday, monday)).filter((o) => o.title.startsWith("Clase de prueba festivo") && o.cancelled).length).toBe(0);

    const actionId = ev.type === "confirmar" ? ev.actionId : "";
    const confirmed = ok(await confirmAction(userId, actionId));
    const after = (await getOccurrences(userId, monday, monday)).filter((o) => o.title.startsWith("Clase de prueba festivo"));
    expect(after.every((o) => o.cancelled)).toBe(true);
    const nextWeek = (await getOccurrences(userId, addDays(monday, 7), addDays(monday, 7))).filter((o) => o.title.startsWith("Clase de prueba festivo"));
    expect(nextWeek.every((o) => !o.cancelled)).toBe(true);

    // En el siguiente mensaje la IA se entera de que se confirmó.
    const chatId = ok(r).chat.id;
    await assistantChat(userId, { conversationId: chatId, message: "Gracias" });
    const [row] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, chatId));
    const userMsgs = (row.messages as { role: string; content: unknown; display?: string }[]).filter((m) => m.role === "user" && m.display);
    expect(String(userMsgs[1].content)).toContain("CONFIRMÓ");
    const [act] = await db.select().from(schema.assistantActions).where(and(eq(schema.assistantActions.id, actionId), eq(schema.assistantActions.conversationId, chatId)));
    expect(act.reported).toBe(true);
    // Se deshace para no dejar un festivo que afecte a otras pruebas.
    ok(await undoChange(userId, confirmed.changeId!));
  });

  it("eliminar un solo día de una actividad que se repite cancela solo ese día", async () => {
    const cats = await getCategories(userId);
    const study = cats.find((c) => c.key === "estudio")!.id;
    const start = addDays(startOfWeek(todayISO()), 7 * 40);
    const s = ok(await createSeries(userId, { title: "Repaso semanal prueba", categoryId: study, weekdays: [2], startMin: 17 * 60, durationMin: 60, startsOn: start }));
    const day = addDays(start, 2);
    const [conv] = await db.insert(schema.conversations).values({ userId, scope: "asistente", title: "prueba", messages: [] }).returning();
    const ctx = { userId, conversationId: conv.id, today: todayISO() };
    const p = await runTool(ctx, "eliminar_actividad", { id: `${s.id}@${day}` });
    expect(p.event?.type).toBe("confirmar");
    expect(p.text).toContain("NO se ha hecho");
    ok(await confirmAction(userId, p.event?.type === "confirmar" ? p.event.actionId : ""));
    const occ = (await getOccurrences(userId, day, addDays(day, 7))).filter((o) => o.title === "Repaso semanal prueba");
    expect(occ.find((o) => o.date === day)?.cancelled).toBe(true);
    expect(occ.find((o) => o.date === addDays(day, 7))?.cancelled).toBe(false);
  });

  it("crear algo que se solapa o una actividad que se repite pide confirmación; sin solape se hace al momento", async () => {
    const [conv] = await db.insert(schema.conversations).values({ userId, scope: "asistente", title: "prueba", messages: [] }).returning();
    const ctx = { userId, conversationId: conv.id, today: todayISO() };
    const day = addDays(startOfWeek(todayISO()), 7 * 45 + 3);
    const first = await runTool(ctx, "crear_actividad", { titulo: "Dentista prueba", categoria: "personal", fecha: day, hora: "17:00", duracion_min: 60 });
    expect(first.event?.type).toBe("cambio");
    const clash = await runTool(ctx, "crear_actividad", { titulo: "Cine prueba", categoria: "cita", fecha: day, hora: "17:30", duracion_min: 90 });
    expect(clash.event?.type).toBe("confirmar");
    expect(clash.event?.summary).toContain("se solapa con «Dentista prueba»");
    expect((await getOccurrences(userId, day, day)).some((o) => o.title === "Cine prueba")).toBe(false);
    ok(await confirmAction(userId, clash.event?.type === "confirmar" ? clash.event.actionId : ""));
    expect((await getOccurrences(userId, day, day)).some((o) => o.title === "Cine prueba")).toBe(true);

    const series = await runTool(ctx, "crear_actividad_repetida", { titulo: "Natación prueba", categoria: "entreno", dias_semana: [0, 2], hora: "19:00", duracion_min: 60, desde: day });
    expect(series.event?.type).toBe("confirmar");
    expect(series.event?.summary).toMatch(/cada lunes y miércoles de 19:00 a 20:00/);
    const bad = await runTool(ctx, "crear_actividad_repetida", { titulo: "Mal", categoria: "entreno", dias_semana: [0], hora: "23:30", duracion_min: 600 });
    expect(bad.isError).toBe(true); // se valida antes de proponerlo
  });
});
