import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { addDays, isISODate, longDate, todayISO } from "@/lib/dates";
import { checkRefs, run, UserError, type CalResult } from "./calendar";
import type { Tx } from "./changes";

/** Servicios de tareas (interfaz y asistente). Cada cambio queda registrado y se puede deshacer. */

const { tasks, activities } = schema;
const fail = (error: string): CalResult => ({ ok: false, error });
const isoDate = z.string().refine(isISODate, "Fecha no válida.");
const title = z.string().trim().min(1, "Escribe un título para la tarea.").max(200, "El título es demasiado largo.");
const prio = z.enum(["alta", "media", "baja"]);

export const taskInput = z.object({
  title,
  priority: prio.default("media"),
  /** Sin fecha = para hoy (o el día de su actividad). */
  dueDate: isoDate.nullable().optional(),
  activityId: z.uuid("Actividad no válida.").nullable().optional(),
  goalId: z.uuid("Objetivo no válido.").nullable().optional(),
  subjectId: z.uuid("Asignatura no válida.").nullable().optional(),
  notes: z.string().trim().max(2000, "Las notas son demasiado largas.").nullable().optional(),
});
export type TaskInput = z.input<typeof taskInput>;

export const taskPatch = z.object({
  title: title.optional(), priority: prio.optional(), dueDate: isoDate.nullable().optional(),
  goalId: z.uuid("Objetivo no válido.").nullable().optional(),
  notes: z.string().trim().max(2000, "Las notas son demasiado largas.").nullable().optional(),
});
export type TaskPatch = z.input<typeof taskPatch>;

async function ownTask(tx: Tx, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new UserError("Tarea no válida.");
  const [t] = await tx.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
  if (!t) throw new UserError("No se ha encontrado la tarea.");
  return t;
}

const dayText = (d: string | null) => (!d ? "sin fecha" : d === todayISO() ? "hoy" : `el ${longDate(d).toLowerCase()}`);
const moveText = (d: string | null) => (!d ? "sin fecha" : d === todayISO() ? "a hoy" : d === addDays(todayISO(), 1) ? "a mañana" : `al ${longDate(d).toLowerCase()}`);

export async function createTask(userId: string, input: TaskInput, source = "usuario"): Promise<CalResult> {
  const p = taskInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const t = p.data;
    await checkRefs(rec.tx, userId, null, t.subjectId, t.goalId);
    let due = t.dueDate === undefined ? todayISO() : t.dueDate;
    if (t.activityId) {
      const [a] = await rec.tx.select({ date: activities.date }).from(activities).where(and(eq(activities.id, t.activityId), eq(activities.userId, userId)));
      if (!a) throw new UserError("No se ha encontrado la actividad.");
      if (t.dueDate === undefined) due = a.date ?? due;
    }
    const [row] = await rec.tx.insert(tasks).values({
      userId, title: t.title, priority: t.priority, dueDate: due, activityId: t.activityId ?? null, goalId: t.goalId ?? null, subjectId: t.subjectId ?? null, notes: t.notes || null,
    }).returning();
    rec.created("tasks", { id: row.id });
    return { summary: `Tarea «${row.title}» añadida ${row.dueDate ? "para " : ""}${dayText(row.dueDate)}`, message: "Tarea añadida.", id: row.id, check: [] };
  });
}

export async function updateTask(userId: string, id: string, patch: TaskPatch, source = "usuario"): Promise<CalResult> {
  const p = taskPatch.safeParse(patch);
  if (!p.success) return fail(p.error.issues[0].message);
  return run(userId, source, async (rec) => {
    const cur = await ownTask(rec.tx, userId, id);
    await checkRefs(rec.tx, userId, null, null, p.data.goalId);
    const set = Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined));
    if (!Object.keys(set).length) throw new UserError("No hay nada que cambiar.");
    await rec.before("tasks", { id });
    await rec.tx.update(tasks).set(set).where(eq(tasks.id, id));
    const summary = p.data.dueDate !== undefined && p.data.dueDate !== cur.dueDate
      ? `Tarea «${p.data.title ?? cur.title}» pasada ${moveText(p.data.dueDate)}`
      : `Tarea «${p.data.title ?? cur.title}» editada`;
    return { summary, id, check: [] };
  });
}

export async function setTaskDone(userId: string, id: string, done: boolean, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const t = await ownTask(rec.tx, userId, id);
    await rec.before("tasks", { id });
    await rec.tx.update(tasks).set({ done, doneAt: done ? new Date() : null }).where(eq(tasks.id, id));
    return { summary: `Tarea «${t.title}» ${done ? "completada" : "marcada como pendiente"}`, id, check: [] };
  });
}

export async function deleteTask(userId: string, id: string, source = "usuario"): Promise<CalResult> {
  return run(userId, source, async (rec) => {
    const t = await ownTask(rec.tx, userId, id);
    await rec.before("tasks", { id });
    await rec.tx.delete(tasks).where(eq(tasks.id, id));
    return { summary: `Tarea «${t.title}» eliminada`, check: [] };
  });
}
