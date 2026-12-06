import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, db, schema } from "@/db";
import { getUserId } from "@/lib/data";
import { goalsWithProgress } from "@/lib/goal-data";
import { createActivity, setDone, type CalResult } from "./calendar";
import { undoChange } from "./changes";
import { copyGoalToNextPeriod, createGoal, deleteGoal, logGoalProgress, planGoalBlocks, saveReview, setGoalDone, updateGoal } from "./goals";
import { createTask, deleteTask, setTaskDone, updateTask } from "./tasks";

// Periodo de pruebas lejano para no cruzarse con otras pruebas: semana del lunes 1 de marzo de 2027
const MON = "2027-03-01", TUE = "2027-03-02";
let userId = "";
const cat: Record<string, string> = {};
function ok<T extends CalResult | { ok: boolean; error?: string }>(r: T) {
  if (!r.ok) throw new Error((r as { error: string }).error);
  return r as Extract<T, { ok: true }>;
}
const progressOf = async (id: string) => (await goalsWithProgress(userId, (g) => g.id === id)).picked[0]?.progress;

beforeAll(async () => {
  userId = await getUserId();
  const cats = await db.select().from(schema.categories).where(eq(schema.categories.userId, userId));
  for (const c of cats) cat[c.key] = c.id;
});
afterAll(async () => { await closeDb(); });

describe("objetivos", () => {
  it("valida: meta obligatoria si se puede medir y periodo del objetivo superior", async () => {
    expect(await createGoal(userId, { level: "semanal", date: MON, title: "Sin meta", measurable: true, metric: "horas" }))
      .toEqual({ ok: false, error: "Indica la meta (cuánto quieres conseguir)." });
    const month = ok(await createGoal(userId, { level: "mensual", date: "2027-04-10", title: "Abril" }));
    const r = await createGoal(userId, { level: "semanal", date: MON, title: "Fuera de abril", parentId: month.id });
    expect(r.ok).toBe(false);
    const daily = ok(await createGoal(userId, { level: "diario", date: MON, title: "Diario" }));
    const r2 = await createGoal(userId, { level: "semanal", date: MON, title: "Padre diario", parentId: daily.id });
    expect(r2.ok).toBe(false);
  });

  it("el progreso de horas sale de lo completado en el calendario y los padres se actualizan solos", async () => {
    const month = ok(await createGoal(userId, { level: "mensual", date: MON, title: "Marzo de estudio" }));
    const week = ok(await createGoal(userId, { level: "semanal", date: TUE, title: "Estudiar 2 horas", measurable: true, metric: "horas", target: 2, categoryId: cat.estudio, parentId: month.id }));
    const g = (await goalsWithProgress(userId, (x) => x.id === week.id!)).picked[0];
    expect(g.periodStart).toBe(MON); // se guarda el lunes
    expect(g.progress.pct).toBe(0);
    const a = ok(await createActivity(userId, { title: "Estudio", categoryId: cat.estudio, date: TUE, startMin: 1000, durationMin: 60 }));
    ok(await setDone(userId, a.id!, true));
    expect((await progressOf(week.id!))!.pct).toBe(50);
    expect((await progressOf(month.id!))!.pct).toBe(50); // media de sus objetivos más pequeños
  });

  it("tareas del objetivo, valor apuntado a mano, cumplido y deshacer", async () => {
    const g = ok(await createGoal(userId, { level: "semanal", date: MON, title: "Tres acciones", measurable: true, metric: "tareas", target: 3 }));
    const t1 = ok(await createTask(userId, { title: "Acción 1", goalId: g.id, dueDate: MON }));
    ok(await createTask(userId, { title: "Acción 2", goalId: g.id, dueDate: MON }));
    ok(await setTaskDone(userId, t1.id!, true));
    expect((await progressOf(g.id!))!.value).toBe(1);
    const [row] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, t1.id!));
    expect(row.doneAt).not.toBeNull();

    expect((await logGoalProgress(userId, g.id!, 5)).ok).toBe(false); // no es «lo apunto yo»
    const pages = ok(await createGoal(userId, { level: "semanal", date: MON, title: "Leer 100 páginas", measurable: true, metric: "manual", target: 100, unit: "páginas" }));
    const logged = ok(await logGoalProgress(userId, pages.id!, 40));
    expect((await progressOf(pages.id!))!.pct).toBe(40);
    ok(await undoChange(userId, logged.changeId!));
    expect((await progressOf(pages.id!))!.pct).toBe(0);

    ok(await setGoalDone(userId, pages.id!, true));
    expect((await progressOf(pages.id!))!.achieved).toBe(true);
  });

  it("borrar conserva los objetivos más pequeños y las tareas; deshacer lo devuelve todo", async () => {
    const parent = ok(await createGoal(userId, { level: "mensual", date: MON, title: "Padre a borrar" }));
    const child = ok(await createGoal(userId, { level: "semanal", date: MON, title: "Hijo", parentId: parent.id }));
    const task = ok(await createTask(userId, { title: "Tarea del padre", goalId: parent.id }));
    const del = ok(await deleteGoal(userId, parent.id!));
    const [c] = await db.select().from(schema.goals).where(eq(schema.goals.id, child.id!));
    expect(c.parentId).toBeNull();
    const [t] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, task.id!));
    expect(t.goalId).toBeNull();
    ok(await undoChange(userId, del.changeId!));
    const [c2] = await db.select().from(schema.goals).where(eq(schema.goals.id, child.id!));
    expect(c2.parentId).toBe(parent.id);
    const [t2] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, task.id!));
    expect(t2.goalId).toBe(parent.id);
  });

  it("pasar a la semana siguiente copia el objetivo sin su progreso y no lo duplica", async () => {
    const g = ok(await createGoal(userId, { level: "semanal", date: MON, title: "Repetible", measurable: true, metric: "manual", target: 10 }));
    ok(await logGoalProgress(userId, g.id!, 3));
    const copy = ok(await copyGoalToNextPeriod(userId, g.id!));
    const [row] = await db.select().from(schema.goals).where(eq(schema.goals.id, copy.id!));
    expect(row.periodStart).toBe("2027-03-08");
    expect(Number(row.current)).toBe(0);
    expect((await copyGoalToNextPeriod(userId, g.id!)).ok).toBe(false);
  });

  it("no se cambia de periodo un objetivo con objetivos más pequeños", async () => {
    const p = ok(await createGoal(userId, { level: "mensual", date: MON, title: "Con hijos" }));
    ok(await createGoal(userId, { level: "semanal", date: MON, title: "Hijo 2", parentId: p.id }));
    expect((await updateGoal(userId, p.id!, { date: "2027-05-01" })).ok).toBe(false);
    ok(await updateGoal(userId, p.id!, { title: "Con hijos (editado)", priority: "alta" }));
  });

  it("repartir horas crea bloques planificables sin duplicar lo ya previsto", async () => {
    const g = ok(await createGoal(userId, { level: "semanal", date: "2099-03-02", title: "Horas futuras", measurable: true, metric: "horas", target: 2.5, categoryId: cat.estudio }));
    const r = ok(await planGoalBlocks(userId, g.id!, 60));
    const blocks = await db.select().from(schema.activities).where(eq(schema.activities.goalId, g.id!));
    expect(blocks.map((b) => b.durationMin).sort()).toEqual([30, 60, 60]);
    expect(blocks.every((b) => b.kind === "planificable" && b.date === null && b.dueDate === "2099-03-08")).toBe(true);
    expect((await planGoalBlocks(userId, g.id!, 60)).ok).toBe(false); // ya está todo previsto
    ok(await undoChange(userId, r.changeId!));
    expect(await db.select().from(schema.activities).where(eq(schema.activities.goalId, g.id!))).toHaveLength(0);
  });

  it("guarda las notas de la revisión semanal (una por semana)", async () => {
    ok(await saveReview(userId, TUE, "Bien"));
    ok(await saveReview(userId, MON, "Mejor"));
    const rows = await db.select().from(schema.goalReviews).where(eq(schema.goalReviews.weekStart, MON));
    expect(rows).toHaveLength(1);
    expect(rows[0].notes).toBe("Mejor");
  });
});

describe("tareas", () => {
  it("se reprograman, cambian de prioridad y se borran con deshacer", async () => {
    const t = ok(await createTask(userId, { title: "Llamar", dueDate: MON }));
    const moved = ok(await updateTask(userId, t.id!, { dueDate: TUE, priority: "alta" }));
    expect(moved.message).toContain("pasada al");
    const del = ok(await deleteTask(userId, t.id!));
    expect(await db.select().from(schema.tasks).where(eq(schema.tasks.id, t.id!))).toHaveLength(0);
    ok(await undoChange(userId, del.changeId!));
    const [row] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, t.id!));
    expect(row.dueDate).toBe(TUE);
    expect(row.priority).toBe("alta");
    expect((await createTask(userId, { title: "x", goalId: "00000000-0000-4000-8000-000000000000" })).ok).toBe(false);
  });
});
