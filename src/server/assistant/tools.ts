import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { db, schema } from "@/db";
import {
  getAllDay, getAvailability, getBacklog, getCategories, getOccurrences, getSubjects, getTasks,
} from "@/lib/data";
import { addDays, DOW_LONG, formatMinutes, isISODate, longDate, startOfWeek, weekday } from "@/lib/dates";
import { goalsWithProgress } from "@/lib/goal-data";
import { LEVEL_LABEL, periodLabel, progressText } from "@/lib/goals";
import { getExams } from "@/lib/study-data";
import { getRoutines, getSports, getTrainingOverview } from "@/lib/training-data";
import { durationLabel } from "@/lib/time";
import { seriesOccursOn } from "@/lib/occurrences";
import {
  activityInput, applyPlan, cancelOccurrence, createActivity, createSeries, deleteActivity, deleteSeries, editOccurrence, markHoliday,
  seriesInput, setDone, updateActivity, type ActivityInput, type ActivityPatch, type CalResult, type SeriesInput,
} from "../calendar";
import { createTask, deleteTask, setTaskDone, updateTask } from "../tasks";
import { createGoal, deleteGoal, logGoalProgress } from "../goals";
import { createExam } from "../study/service";
import { logSession } from "../training/service";
import { proposePlan } from "../planning";

/**
 * Herramientas del asistente. La IA nunca toca la base de datos directamente: solo puede usar estas funciones,
 * que validan todo con los mismos servicios que la interfaz.
 * - «leer»: consultan datos.
 * - «cambiar»: cambios corrientes; se aplican y se pueden deshacer con un botón.
 * - «confirmar»: borrar o cambios grandes. No se hacen: se guarda la propuesta y la persona la confirma o la cancela.
 */

const SOURCE = "asistente";
const { activities, goals, recurringSeries, seriesExceptions, categories, topics } = schema;

export type ToolCtx = { userId: string; conversationId: string; today: string };
/** Lo que se enseña en el chat junto a la respuesta. */
export type ChatEvent =
  | { type: "cambio"; summary: string; changeId: string | null; conflicts?: string[] }
  | { type: "confirmar"; actionId: string; summary: string };
export type ToolOutcome = { text: string; isError?: boolean; event?: ChatEvent };

class ToolFail extends Error {}
const fail = (msg: string): never => { throw new ToolFail(msg); };

// ---------- Utilidades ----------
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const hhmm = (m: number | null | undefined) => (m == null ? "" : formatMinutes(m));
const dayName = (d: string) => `${longDate(d).toLowerCase()} (${d})`;
/** Fecha para los textos que ve la persona (sin el formato técnico). */
const dayText = (d: string) => longDate(d).toLowerCase();

function parseHour(v: string | undefined | null): number | null {
  if (v == null || v === "") return null;
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(v.trim());
  if (!m) fail(`Hora no válida: «${v}». Usa el formato HH:MM.`);
  const h = Number(m![1]), min = Number(m![2] ?? 0);
  if (h > 23 || min > 59) fail(`Hora no válida: «${v}».`);
  return h * 60 + min;
}

function checkDate(v: string | undefined | null, label = "fecha"): string | null {
  if (v == null || v === "") return null;
  if (!isISODate(v)) fail(`La ${label} «${v}» no es válida. Usa el formato AAAA-MM-DD.`);
  return v;
}

/** Busca por nombre (sin tildes ni mayúsculas): primero exacto, luego que lo contenga. */
function pick<T>(rows: T[], text: string, nameOf: (r: T) => string, what: string): T {
  const q = norm(text);
  const exact = rows.filter((r) => norm(nameOf(r)) === q);
  if (exact.length === 1) return exact[0];
  const partial = rows.filter((r) => norm(nameOf(r)).includes(q) || (q.length > 3 && q.includes(norm(nameOf(r)))));
  if (partial.length === 1) return partial[0];
  const options = rows.slice(0, 30).map((r) => `«${nameOf(r)}»`).join(", ");
  if (!partial.length && !exact.length) return fail(`No encuentro ${what} «${text}». Opciones: ${options || "ninguna"}.`);
  return fail(`Hay varias opciones para ${what} «${text}»: ${(exact.length ? exact : partial).slice(0, 10).map((r) => `«${nameOf(r)}»`).join(", ")}. Pregunta cuál.`);
}

async function categoryId(userId: string, text: string) {
  const cats = await getCategories(userId);
  const byKey = cats.find((c) => c.key === norm(text));
  return (byKey ?? pick(cats, text, (c) => c.name, "la categoría")).id;
}
async function subjectId(userId: string, text: string | undefined | null) {
  if (!text) return null;
  return pick(await getSubjects(userId), text, (s) => s.name, "la asignatura").id;
}

async function findTask(userId: string, input: { id?: string; titulo?: string }) {
  const all = await getTasks(userId);
  if (input.id) {
    const t = all.find((x) => x.id === input.id);
    if (!t) fail("No se ha encontrado esa tarea. Consulta las tareas para ver sus ids.");
    return t!;
  }
  if (!input.titulo) return fail("Indica el id o el título de la tarea.");
  const pending = all.filter((t) => !t.done);
  try {
    return pick(pending, input.titulo, (t) => t.title, "la tarea");
  } catch (e) {
    // Si no está entre las pendientes, se busca también entre las hechas.
    if (e instanceof ToolFail && /No encuentro/.test(e.message)) return pick(all, input.titulo, (t) => t.title, "la tarea");
    throw e;
  }
}

/** Datos de una actividad o de un día de una serie a partir de su id («serie@AAAA-MM-DD» o id). */
async function describeTarget(userId: string, id: string) {
  if (id.includes("@")) {
    const [sid, od] = id.split("@");
    if (!z.uuid().safeParse(sid).success || !isISODate(od)) fail("Id de actividad no válido. Usa el id que aparece en la agenda.");
    const [s] = await db.select().from(recurringSeries).where(and(eq(recurringSeries.id, sid), eq(recurringSeries.userId, userId)));
    if (!s) fail("No se ha encontrado esa actividad. Vuelve a consultar la agenda.");
    if (!seriesOccursOn(s, od)) fail("Esa actividad no se repite ese día.");
    return { series: s, date: od, title: s.title, activity: null };
  }
  if (!z.uuid().safeParse(id).success) fail("Id de actividad no válido. Usa el id que aparece en la agenda.");
  const [a] = await db.select().from(activities).where(and(eq(activities.id, id), eq(activities.userId, userId)));
  if (!a) fail("No se ha encontrado esa actividad. Vuelve a consultar la agenda.");
  return { series: null, date: a.date, title: a.title, activity: a };
}

/** Lo que ya hay en el calendario a esa hora (sin contar la propia actividad ni lo cancelado). */
async function overlaps(userId: string, date: string, startMin: number, durationMin: number, exceptKey?: string) {
  const occ = await getOccurrences(userId, date, date);
  return occ.filter((o) => !o.cancelled && o.key !== exceptKey && o.date === date && o.startMin < startMin + durationMin && startMin < o.startMin + o.durationMin)
    .slice(0, 4).map((o) => `«${o.title}» (${hhmm(o.startMin)}–${hhmm(o.startMin + o.durationMin)})`);
}

/** Resultado de un servicio → texto para la IA y evento para el chat (con el resumen completo del registro de cambios). */
async function changed(r: CalResult): Promise<ToolOutcome> {
  if (!r.ok) return { text: `No se ha podido hacer: ${r.error}`, isError: true };
  const logged = r.changeId ? (await db.select({ summary: schema.changeLog.summary }).from(schema.changeLog).where(eq(schema.changeLog.id, r.changeId)))[0]?.summary : null;
  const summary = logged ?? r.message;
  const extra = logged && !r.message.startsWith(logged) && !/^(Tarea|Actividad) añadida\.?$/.test(r.message) ? ` ${r.message}` : "";
  const conflicts = r.conflicts.map((c) => `«${c.title}» se solapa con «${c.with}» el ${dayName(c.date)} a las ${hhmm(c.startMin)}`);
  return {
    text: `Hecho: ${summary}.${extra}${r.id ? ` (id: ${r.id})` : ""}${conflicts.length ? `\nAviso de solapes: ${conflicts.join("; ")}.` : ""}\nLa persona puede deshacerlo con el botón «Deshacer».`,
    event: { type: "cambio", summary: `${summary}${extra && /Récord/.test(extra) ? `.${extra}` : ""}`, changeId: r.changeId, ...(conflicts.length ? { conflicts } : {}) },
  };
}

/** Guarda una acción para que la persona la confirme. No cambia nada todavía. */
async function propose(ctx: ToolCtx, tool: string, input: unknown, summary: string, extra = ""): Promise<ToolOutcome> {
  const [row] = await db.insert(schema.assistantActions).values({ userId: ctx.userId, conversationId: ctx.conversationId, tool, input: input as object, summary }).returning({ id: schema.assistantActions.id });
  return {
    text: `PENDIENTE DE CONFIRMACIÓN (todavía NO se ha hecho): «${summary}».${extra ? `\n${extra}` : ""}\nLa aplicación le enseña a la persona los botones «Confirmar» y «Cancelar». Dile brevemente qué se hará y que lo confirme con el botón si está de acuerdo. No digas que ya está hecho.`,
    event: { type: "confirmar", actionId: row.id, summary },
  };
}

// ---------- Definición de las herramientas ----------
type Kind = "leer" | "cambiar" | "confirmar";
type Def<S extends z.ZodType = z.ZodType> = { name: string; description: string; kind: Kind; input: S; run: (ctx: ToolCtx, input: z.infer<S>) => Promise<ToolOutcome> };
const def = <S extends z.ZodType>(d: Def<S>) => d as unknown as Def;

const fecha = (desc: string) => z.string().describe(`${desc} (AAAA-MM-DD)`);
const hora = (desc: string) => z.string().describe(`${desc} (HH:MM, 24 h)`);
const taskRef = { id: z.string().optional().describe("Id de la tarea (de consultar_tareas)"), titulo: z.string().optional().describe("Título de la tarea, si no tienes el id") };
const prioridad = z.enum(["alta", "media", "baja"]);

const TOOLS: Def[] = [
  // ----- Consultas -----
  def({
    name: "consultar_agenda", kind: "leer",
    description: "Agenda de un rango de días (máximo 31): actividades con su hora, clases, días completos (festivos, viajes) y tareas de cada día. Cada actividad lleva su id para moverla, marcarla o eliminarla.",
    input: z.object({ desde: fecha("Primer día"), hasta: fecha("Último día").optional() }),
    run: async ({ userId }, i) => {
      const from = checkDate(i.desde, "fecha de inicio")!;
      let to = checkDate(i.hasta, "fecha de fin") ?? from;
      if (to < from) fail("La fecha de fin es anterior a la de inicio.");
      let note = "";
      if (addDays(from, 30) < to) { to = addDays(from, 30); note = `\n(Solo se muestran 31 días, hasta el ${to}.)`; }
      const [occ, allDay, cats, allTasks] = await Promise.all([getOccurrences(userId, from, to), getAllDay(userId, from, to), getCategories(userId), getTasks(userId)]);
      const cat = new Map(cats.map((c) => [c.id, c.name]));
      const out: string[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const lines: string[] = [];
        for (const a of allDay.filter((x) => x.date <= d && x.endDate >= d)) lines.push(`- Todo el día: «${a.title}» · ${cat.get(a.categoryId) ?? ""} [id: ${a.id}]`);
        for (const o of occ.filter((x) => x.date === d).sort((a, b) => a.startMin - b.startMin)) {
          const state = o.cancelled ? ` (CANCELADA${o.cancelReason ? `: ${o.cancelReason}` : ""})` : o.done ? " (hecha)" : "";
          const kind = o.kind === "recurrente" ? (o.locked ? "clase fija" : "se repite") : o.kind;
          lines.push(`- ${hhmm(o.startMin)}–${hhmm(o.startMin + o.durationMin)} «${o.title}» · ${cat.get(o.categoryId) ?? ""} · ${kind}${state} [id: ${o.key}]`);
        }
        for (const t of allTasks.filter((x) => x.dueDate === d)) lines.push(`- Tarea${t.done ? " hecha" : ""}: «${t.title}» (prioridad ${t.priority}) [id tarea: ${t.id}]`);
        out.push(`${dayName(d)}:\n${lines.length ? lines.join("\n") : "- Nada"}`);
      }
      return { text: out.join("\n\n") + note };
    },
  }),
  def({
    name: "consultar_tareas", kind: "leer",
    description: "Tareas pendientes (con fecha, prioridad e id), atrasadas, y actividades que esperan en «Por planificar» (sin día ni hora).",
    input: z.object({ incluir_hechas: z.boolean().optional().describe("Incluir también las completadas en los últimos 7 días") }),
    run: async ({ userId, today }, i) => {
      const [all, backlog] = await Promise.all([getTasks(userId), getBacklog(userId)]);
      const pending = all.filter((t) => !t.done).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
      const fmt = (t: (typeof all)[number]) => `- «${t.title}» · ${t.dueDate ? (t.dueDate < today ? `ATRASADA (era el ${t.dueDate})` : t.dueDate === today ? "hoy" : t.dueDate) : "sin fecha"} · prioridad ${t.priority}${t.notes ? ` · notas: ${t.notes.slice(0, 120)}` : ""} [id: ${t.id}]`;
      const parts = [`Tareas pendientes (${pending.length}):\n${pending.slice(0, 80).map(fmt).join("\n") || "- Ninguna"}`];
      if (i.incluir_hechas) {
        const since = addDays(today, -7);
        const done = all.filter((t) => t.done && (t.dueDate ?? today) >= since).slice(0, 40);
        parts.push(`Completadas recientemente:\n${done.map((t) => `- «${t.title}» [id: ${t.id}]`).join("\n") || "- Ninguna"}`);
      }
      parts.push(`Por planificar (actividades sin día ni hora):\n${backlog.map((a) => `- «${a.title}» · ${durationLabel(a.durationMin)}${a.dueDate ? ` · fecha límite ${a.dueDate}` : ""} · prioridad ${a.priority} [id: ${a.id}]`).join("\n") || "- Nada"}`);
      return { text: parts.join("\n\n") };
    },
  }),
  def({
    name: "consultar_objetivos", kind: "leer",
    description: "Objetivos actuales y futuros (diarios, semanales, mensuales y anuales) con su progreso real calculado por la aplicación.",
    input: z.object({}),
    run: async ({ userId, today }) => {
      const { picked } = await goalsWithProgress(userId, (g) => g.periodStart <= addDays(today, 370));
      const list = picked.filter((g) => g.periodEnd >= today);
      if (!list.length) return { text: "No hay objetivos actuales ni futuros." };
      return {
        text: list.map((g) => `- [${LEVEL_LABEL[g.level as keyof typeof LEVEL_LABEL]} · ${periodLabel(g.level as never, g.periodStart, today)} (${g.periodStart} a ${g.periodEnd})] «${g.title}» — ${progressText(g, g.progress)}${g.progress.target != null ? ` (${g.progress.pct} %)` : ""}${g.done ? " · cumplido" : ""}${g.measurable && g.metric === "manual" ? " · se apunta a mano" : ""} [id: ${g.id}]`).join("\n"),
      };
    },
  }),
  def({
    name: "consultar_estudios", kind: "leer",
    description: "Asignaturas, sus temas y los próximos exámenes con su temario.",
    input: z.object({}),
    run: async ({ userId, today }) => {
      const [subs, exams, tps] = await Promise.all([
        getSubjects(userId), getExams(userId, { from: today }),
        db.select({ subjectId: topics.subjectId, name: topics.name }).from(topics).where(eq(topics.userId, userId)).orderBy(asc(topics.sortOrder)),
      ]);
      if (!subs.length) return { text: "No hay asignaturas todavía." };
      const name = new Map(subs.map((s) => [s.id, s.name]));
      const subjects = subs.map((s) => {
        const t = tps.filter((x) => x.subjectId === s.id).map((x) => x.name);
        return `- ${s.name}${s.teacher ? ` (prof. ${s.teacher})` : ""}: ${t.length ? `temas: ${t.slice(0, 25).join(", ")}` : "sin temas"}`;
      });
      const ex = exams.map((e) => `- ${dayName(e.date)}${e.startMin != null ? ` a las ${hhmm(e.startMin)}` : ""}: «${e.title}» · ${name.get(e.subjectId ?? "") ?? ""}${e.topics.length ? ` · temario: ${e.topics.map((t) => t.name).join(", ")}` : ""} [id: ${e.id}]`);
      return { text: `Asignaturas:\n${subjects.join("\n")}\n\nPróximos exámenes:\n${ex.join("\n") || "- Ninguno"}` };
    },
  }),
  def({
    name: "consultar_entrenamientos", kind: "leer",
    description: "Deportes, rutinas, entrenamientos de esta semana (hechos y previstos), racha y recuperación muscular.",
    input: z.object({}),
    run: async ({ userId, today }) => {
      const [sports, routines, ov] = await Promise.all([getSports(userId), getRoutines(userId), getTrainingOverview(userId, today)]);
      if (!sports.length) return { text: "No hay deportes configurados todavía." };
      const sp = new Map(sports.map((s) => [s.id, s.name]));
      return {
        text: [
          `Deportes: ${sports.map((s) => `${s.name}${s.goal ? ` (objetivo: ${s.goal})` : ""}`).join("; ")}`,
          `Rutinas: ${routines.map((r) => `«${r.name}» (${sp.get(r.sportId) ?? ""}, ${r.items.length} ejercicios)`).join("; ") || "ninguna"}`,
          `Esta semana (${ov.monday} a ${ov.sunday}): ${ov.week.length} entrenamientos, ${minutes(ov.minutes)} (semana anterior: ${minutes(ov.prevMinutes)}). Racha: ${ov.streak} semanas.`,
          `Hechos:\n${ov.week.map((s) => `- ${s.date}: ${sp.get(s.sportId) ?? ""}${s.routine ? ` · ${s.routine}` : ""} · ${minutes(s.durationMin)}`).join("\n") || "- Ninguno"}`,
          `Previstos en el calendario:\n${ov.planned.map((p) => `- ${p.date} ${hhmm(p.startMin)} «${p.title}»${p.logged || p.done ? " (hecho)" : ""} [id: ${p.key}]`).join("\n") || "- Ninguno"}`,
          `Recuperación muscular: ${ov.recovery.map((r) => `${r.group}: ${r.status}${r.days != null ? ` (hace ${r.days} días)` : ""}`).join("; ") || "sin datos"}`,
        ].join("\n"),
      };
    },
  }),
  def({
    name: "buscar_huecos", kind: "leer",
    description: "Huecos libres dentro de la disponibilidad configurada (máximo 7 días), sin solaparse con lo que ya hay en el calendario.",
    input: z.object({ desde: fecha("Primer día"), hasta: fecha("Último día").optional(), duracion_min: z.number().int().min(5).max(16 * 60).optional().describe("Duración mínima del hueco en minutos (por defecto 30)") }),
    run: async ({ userId }, i) => {
      const from = checkDate(i.desde)!;
      let to = checkDate(i.hasta) ?? from;
      if (to < from) fail("La fecha de fin es anterior a la de inicio.");
      if (addDays(from, 6) < to) to = addDays(from, 6);
      const min = i.duracion_min ?? 30;
      const [avail, occ, allDay, cats] = await Promise.all([getAvailability(userId), getOccurrences(userId, from, to), getAllDay(userId, from, to), getCategories(userId)]);
      const trip = cats.find((c) => c.key === "viaje")?.id;
      const out: string[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        if (allDay.some((a) => a.categoryId === trip && a.date <= d && a.endDate >= d)) { out.push(`${dayName(d)}: de viaje`); continue; }
        const busy = occ.filter((o) => o.date === d && !o.cancelled).map((o) => [o.startMin, o.startMin + o.durationMin] as const).sort((a, b) => a[0] - b[0]);
        const free: string[] = [];
        for (const w of avail.filter((a) => a.weekday === weekday(d))) {
          let t = w.startMin;
          for (const [s, e] of busy) {
            if (e <= t || s >= w.endMin) continue;
            if (s - t >= min) free.push(`${hhmm(t)}–${hhmm(s)}`);
            t = Math.max(t, e);
          }
          if (w.endMin - t >= min) free.push(`${hhmm(t)}–${hhmm(w.endMin)}`);
        }
        out.push(`${dayName(d)}: ${free.join(", ") || "sin huecos"}`);
      }
      return { text: `Huecos libres de al menos ${durationLabel(min)}:\n${out.join("\n")}` };
    },
  }),

  // ----- Cambios corrientes (se pueden deshacer) -----
  def({
    name: "crear_tarea", kind: "cambiar",
    description: "Añade una tarea. Sin fecha, queda para hoy.",
    input: z.object({ titulo: z.string(), fecha: fecha("Día de la tarea").optional(), sin_fecha: z.boolean().optional().describe("true para dejarla sin fecha"), prioridad: prioridad.optional(), notas: z.string().optional(), asignatura: z.string().optional().describe("Nombre de la asignatura, si es de estudios") }),
    run: async ({ userId }, i) => changed(await createTask(userId, {
      title: i.titulo, priority: i.prioridad ?? "media", dueDate: i.sin_fecha ? null : (checkDate(i.fecha) ?? undefined), notes: i.notas ?? null, subjectId: await subjectId(userId, i.asignatura),
    }, SOURCE)),
  }),
  def({
    name: "completar_tarea", kind: "cambiar",
    description: "Marca una tarea como hecha (o como pendiente otra vez con hecha=false).",
    input: z.object({ ...taskRef, hecha: z.boolean().optional() }),
    run: async ({ userId }, i) => { const t = await findTask(userId, i); return changed(await setTaskDone(userId, t.id, i.hecha ?? true, SOURCE)); },
  }),
  def({
    name: "editar_tarea", kind: "cambiar",
    description: "Cambia el título, la fecha (p. ej. pasarla a mañana), la prioridad o las notas de una tarea.",
    input: z.object({ ...taskRef, nuevo_titulo: z.string().optional(), fecha: fecha("Nueva fecha").optional(), sin_fecha: z.boolean().optional(), prioridad: prioridad.optional(), notas: z.string().optional() }),
    run: async ({ userId }, i) => {
      const t = await findTask(userId, i);
      return changed(await updateTask(userId, t.id, {
        title: i.nuevo_titulo, priority: i.prioridad, notes: i.notas, dueDate: i.sin_fecha ? null : (checkDate(i.fecha) ?? undefined),
      }, SOURCE));
    },
  }),
  def({
    name: "crear_actividad", kind: "cambiar",
    description: "Crea una actividad en el calendario: con día y hora (puntual), de día completo (viaje, evento) o planificable (sin hora: va a «Por planificar» para que el planificador la coloque). Usa una de las categorías de la lista del contexto (clave o nombre).",
    input: z.object({
      titulo: z.string(), categoria: z.string().describe("Clave o nombre de la categoría"),
      fecha: fecha("Día").optional(), hora: hora("Hora de inicio").optional(), duracion_min: z.number().int().min(5).max(16 * 60).optional(),
      todo_el_dia: z.boolean().optional(), fecha_fin: fecha("Último día, para días completos de varios días").optional(),
      planificable: z.boolean().optional().describe("true si la app debe buscarle hueco (sin hora fija)"),
      fecha_limite: fecha("Fecha límite de una planificable").optional(), prioridad: prioridad.optional(),
      asignatura: z.string().optional(), notas: z.string().optional(),
    }),
    run: async (ctx, i) => {
      const { userId } = ctx;
      const date = checkDate(i.fecha), start = parseHour(i.hora);
      const allDay = !!i.todo_el_dia;
      const plan = !allDay && (i.planificable || start == null);
      const input: ActivityInput = {
        title: i.titulo, categoryId: await categoryId(userId, i.categoria), subjectId: await subjectId(userId, i.asignatura),
        kind: plan ? "planificable" : "puntual", date: allDay ? date : plan ? (start != null ? date : null) : date, startMin: allDay ? null : start,
        durationMin: i.duracion_min ?? 60, allDay, endDate: allDay ? checkDate(i.fecha_fin) : null,
        priority: i.prioridad ?? "media", dueDate: checkDate(i.fecha_limite), notes: i.notas ?? null,
      };
      const v = activityInput.safeParse(input);
      if (!v.success) return fail(v.error.issues[0].message);
      // Si se solapa con algo, no se crea sin preguntar.
      if (!allDay && date && start != null) {
        const clash = await overlaps(userId, date, start, input.durationMin ?? 60);
        if (clash.length) return propose(ctx, "crear_actividad", { activity: input }, `Crear «${i.titulo}» el ${dayText(date)} a las ${hhmm(start)}, aunque se solapa con ${clash.join(", ")}`);
      }
      return changed(await createActivity(userId, input, SOURCE));
    },
  }),
  def({
    name: "crear_actividad_repetida", kind: "confirmar",
    description: "Propone una actividad que se repite cada semana (p. ej. entreno los lunes y miércoles). Como cambia el horario de muchas semanas, la persona tiene que confirmarlo.",
    input: z.object({
      titulo: z.string(), categoria: z.string(), dias_semana: z.array(z.number().int().min(0).max(6)).min(1).describe("0 = lunes … 6 = domingo"),
      hora: hora("Hora de inicio"), duracion_min: z.number().int().min(5).max(16 * 60), desde: fecha("Primer día").optional(), hasta: fecha("Último día").optional(),
      asignatura: z.string().optional(), notas: z.string().optional(),
    }),
    run: async (ctx, i) => {
      const input: SeriesInput = {
        title: i.titulo, categoryId: await categoryId(ctx.userId, i.categoria), subjectId: await subjectId(ctx.userId, i.asignatura),
        weekdays: i.dias_semana, startMin: parseHour(i.hora) ?? fail("Indica la hora."), durationMin: i.duracion_min,
        startsOn: checkDate(i.desde) ?? ctx.today, endsOn: checkDate(i.hasta), notes: i.notas ?? null,
      };
      const v = seriesInput.safeParse(input);
      if (!v.success) return fail(v.error.issues[0].message);
      const s = v.data;
      const days = s.weekdays.map((d) => DOW_LONG[d]);
      const list = days.length > 1 ? `${days.slice(0, -1).join(", ")} y ${days[days.length - 1]}` : days[0];
      return propose(ctx, "crear_actividad_repetida", { series: input },
        `Crear «${s.title}» cada ${list} de ${hhmm(s.startMin)} a ${hhmm(s.startMin + s.durationMin)}, desde el ${dayText(s.startsOn)}${s.endsOn ? ` hasta el ${dayText(s.endsOn)}` : ""}`);
    },
  }),
  def({
    name: "mover_actividad", kind: "cambiar",
    description: "Mueve una actividad a otro día u hora, o cambia su duración o título. Para actividades que se repiten (id «serie@fecha») indica alcance: solo_este (por defecto) o este_y_siguientes.",
    input: z.object({
      id: z.string().describe("Id de la agenda"), fecha: fecha("Nuevo día").optional(), hora: hora("Nueva hora").optional(),
      duracion_min: z.number().int().min(5).max(16 * 60).optional(), titulo: z.string().optional(), alcance: z.enum(["solo_este", "este_y_siguientes"]).optional(),
    }),
    run: async (ctx, i) => {
      const { userId } = ctx;
      const t = await describeTarget(userId, i.id);
      const date = checkDate(i.fecha) ?? undefined, startMin = parseHour(i.hora) ?? undefined;
      const what = [date && `al ${dayText(date)}`, startMin != null && `a las ${hhmm(startMin)}`, i.duracion_min && `con ${durationLabel(i.duracion_min)}`, i.titulo && `con el título «${i.titulo}»`].filter(Boolean).join(" ");
      if (!what) fail("Indica qué hay que cambiar: día, hora, duración o título.");
      if (t.series) {
        const input = { seriesId: t.series.id, originalDate: t.date!, scope: i.alcance === "este_y_siguientes" ? "future" as const : "one" as const, changes: { date, startMin, durationMin: i.duracion_min, title: i.titulo } };
        if (input.scope === "future") return propose(ctx, "mover_actividad", input, `Cambiar «${t.title}» ${what}, desde el ${dayText(t.date!)} en adelante`);
        const cur = (await getOccurrences(userId, addDays(t.date!, -14), addDays(t.date!, 14))).find((o) => o.key === i.id);
        const d = date ?? cur?.date ?? t.date!, st = startMin ?? cur?.startMin ?? t.series.startMin, du = i.duracion_min ?? cur?.durationMin ?? t.series.durationMin;
        const clash = (date || startMin != null || i.duracion_min) ? await overlaps(userId, d, st, du, i.id) : [];
        if (clash.length) return propose(ctx, "mover_actividad", input, `Cambiar «${t.title}» del ${dayText(t.date!)} ${what}, aunque se solapa con ${clash.join(", ")}`);
        return changed(await editOccurrence(userId, input, SOURCE));
      }
      const a = t.activity!;
      const patch: ActivityPatch = { date, durationMin: i.duracion_min, title: i.titulo };
      if (!a.allDay) patch.startMin = startMin ?? (date && a.startMin == null ? fail("Indica también la hora.") : undefined);
      const d = date ?? a.date, st = patch.startMin ?? a.startMin, du = i.duracion_min ?? a.durationMin;
      if (!a.allDay && d && st != null && (date || startMin != null || i.duracion_min)) {
        const clash = await overlaps(userId, d, st, du, a.id);
        if (clash.length) return propose(ctx, "mover_actividad", { activityId: a.id, patch }, `Cambiar «${a.title}» ${what}, aunque se solapa con ${clash.join(", ")}`);
      }
      return changed(await updateActivity(userId, a.id, patch, SOURCE));
    },
  }),
  def({
    name: "marcar_hecha", kind: "cambiar",
    description: "Marca una actividad del calendario como hecha (o pendiente con hecha=false). Las clases no se marcan.",
    input: z.object({ id: z.string().describe("Id de la agenda"), hecha: z.boolean().optional() }),
    run: async ({ userId }, i) => changed(await setDone(userId, i.id, i.hecha ?? true, SOURCE)),
  }),
  def({
    name: "crear_objetivo", kind: "cambiar",
    description: "Crea un objetivo diario, semanal, mensual o anual. Medible con meta: metrica «horas» (horas de una categoría o asignatura en el calendario), «sesiones», «tareas» o «manual» (lo apunta la persona).",
    input: z.object({
      nivel: z.enum(["diario", "semanal", "mensual", "anual"]), titulo: z.string(), fecha: fecha("Cualquier día del periodo (por defecto hoy)").optional(),
      meta: z.number().positive().optional(), unidad: z.string().optional(), metrica: z.enum(["manual", "horas", "sesiones", "tareas"]).optional(),
      categoria: z.string().optional(), asignatura: z.string().optional(), notas: z.string().optional(),
    }),
    run: async ({ userId, today }, i) => changed(await createGoal(userId, {
      level: i.nivel, date: checkDate(i.fecha) ?? today, title: i.titulo, measurable: i.meta != null, metric: i.meta != null ? (i.metrica ?? "manual") : "manual",
      target: i.meta ?? null, unit: i.unidad ?? (i.metrica === "horas" ? "h" : null),
      categoryId: i.categoria ? await categoryId(userId, i.categoria) : null, subjectId: await subjectId(userId, i.asignatura), notes: i.notas ?? null,
    }, SOURCE)),
  }),
  def({
    name: "apuntar_progreso_objetivo", kind: "cambiar",
    description: "Apunta el valor actual de un objetivo medible que se apunta a mano (p. ej. páginas leídas en total).",
    input: z.object({ id: z.string(), valor: z.number().min(0) }),
    run: async ({ userId }, i) => changed(await logGoalProgress(userId, i.id, i.valor, SOURCE)),
  }),
  def({
    name: "crear_examen", kind: "cambiar",
    description: "Apunta un examen en el calendario, con su asignatura y, si se sabe, los temas que entran.",
    input: z.object({ asignatura: z.string(), fecha: fecha("Día del examen"), hora: hora("Hora").optional(), duracion_min: z.number().int().min(5).max(480).optional(), titulo: z.string().optional(), temas: z.array(z.string()).optional().describe("Nombres de los temas que entran"), notas: z.string().optional() }),
    run: async ({ userId }, i) => {
      const sid = (await subjectId(userId, i.asignatura))!;
      const tps = i.temas?.length ? await db.select({ id: topics.id, name: topics.name }).from(topics).where(and(eq(topics.userId, userId), eq(topics.subjectId, sid))) : [];
      const topicIds = (i.temas ?? []).map((t) => pick(tps, t, (x) => x.name, "el tema").id);
      return changed(await createExam(userId, { subjectId: sid, date: checkDate(i.fecha)!, startMin: parseHour(i.hora), durationMin: i.duracion_min ?? 60, title: i.titulo, topicIds, notes: i.notas ?? null }, SOURCE));
    },
  }),
  def({
    name: "registrar_entrenamiento", kind: "cambiar",
    description: "Registra un entrenamiento ya hecho (sin el detalle de series; para eso está la sección Entrenamientos).",
    input: z.object({
      deporte: z.string(), duracion_min: z.number().int().min(1).max(16 * 60), fecha: fecha("Día (por defecto hoy)").optional(), hora: hora("Hora").optional(),
      rutina: z.string().optional(), esfuerzo: z.number().int().min(1).max(10).optional(), notas: z.string().optional(),
      metricas: z.record(z.string(), z.number()).optional().describe("Valores del deporte, p. ej. {\"distancia\": 5}"),
    }),
    run: async ({ userId, today }, i) => {
      const sport = pick(await getSports(userId), i.deporte, (s) => s.name, "el deporte");
      const routine = i.rutina ? pick((await getRoutines(userId)).filter((r) => r.sportId === sport.id), i.rutina, (r) => r.name, "la rutina") : null;
      const metrics: Record<string, number> = {};
      for (const [k, v] of Object.entries(i.metricas ?? {})) {
        const m = pick(sport.metrics ?? [], k, (x) => `${x.label}`, "la medida");
        metrics[m.key] = v;
      }
      return changed(await logSession(userId, { sportId: sport.id, routineId: routine?.id ?? null, date: checkDate(i.fecha) ?? today, startMin: parseHour(i.hora), durationMin: i.duracion_min, effort: i.esfuerzo ?? null, notes: i.notas ?? null, metrics }, SOURCE));
    },
  }),

  // ----- Con confirmación -----
  def({
    name: "eliminar_tarea", kind: "confirmar",
    description: "Propone eliminar una tarea. La persona tiene que confirmarlo con un botón.",
    input: z.object(taskRef),
    run: async (ctx, i) => {
      const t = await findTask(ctx.userId, i);
      return propose(ctx, "eliminar_tarea", { id: t.id }, `Eliminar la tarea «${t.title}»${t.dueDate ? ` (${dayText(t.dueDate)})` : ""}`);
    },
  }),
  def({
    name: "eliminar_actividad", kind: "confirmar",
    description: "Propone eliminar una actividad del calendario. Para una que se repite (id «serie@fecha»): alcance solo_este (cancela solo ese día), este_y_siguientes o toda_la_serie. La persona tiene que confirmarlo.",
    input: z.object({ id: z.string().describe("Id de la agenda"), alcance: z.enum(["solo_este", "este_y_siguientes", "toda_la_serie"]).optional() }),
    run: async (ctx, i) => {
      const t = await describeTarget(ctx.userId, i.id);
      if (t.series) {
        const scope = i.alcance ?? "solo_este";
        const summary = scope === "solo_este" ? `Cancelar «${t.title}» solo el ${dayText(t.date!)}`
          : scope === "este_y_siguientes" ? `Eliminar «${t.title}» desde el ${dayText(t.date!)} en adelante`
            : `Eliminar «${t.title}» por completo (todos sus días, también los pasados)`;
        return propose(ctx, "eliminar_actividad", { seriesId: t.series.id, date: t.date, scope }, summary);
      }
      const a = t.activity!;
      const when = a.date ? ` del ${dayText(a.date)}${a.startMin != null ? ` a las ${hhmm(a.startMin)}` : ""}` : " (de «Por planificar»)";
      return propose(ctx, "eliminar_actividad", { activityId: a.id }, `Eliminar «${a.title}»${when}`);
    },
  }),
  def({
    name: "marcar_festivo", kind: "confirmar",
    description: "Propone marcar un día como festivo: se cancelan SOLO las clases de ese día (el horario sigue igual el resto de semanas). La persona tiene que confirmarlo.",
    input: z.object({ fecha: fecha("Día festivo"), nombre: z.string().optional().describe("Nombre del festivo") }),
    run: async (ctx, i) => {
      const date = checkDate(i.fecha)!;
      const name = (i.nombre ?? "").trim().slice(0, 100) || "Festivo";
      const [school, fest] = await Promise.all(["colegio", "festivo"].map(async (k) => (await db.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, ctx.userId), eq(categories.key, k))))[0]?.id));
      if (fest && (await db.select({ id: activities.id }).from(activities).where(and(eq(activities.userId, ctx.userId), eq(activities.categoryId, fest), eq(activities.date, date)))).length) fail("Ese día ya está marcado como festivo.");
      let classes: string[] = [];
      if (school) {
        const series = await db.select().from(recurringSeries).where(and(eq(recurringSeries.userId, ctx.userId), eq(recurringSeries.categoryId, school)));
        const exc = series.length ? await db.select().from(seriesExceptions).where(and(inArray(seriesExceptions.seriesId, series.map((s) => s.id)), eq(seriesExceptions.originalDate, date), eq(seriesExceptions.kind, "cancel"))) : [];
        classes = series.filter((s) => seriesOccursOn(s, date) && !exc.some((e) => e.seriesId === s.id)).sort((a, b) => a.startMin - b.startMin).map((s) => `${hhmm(s.startMin)} ${s.title}`);
      }
      const n = classes.length;
      const summary = `Marcar el ${dayText(date)} como festivo («${name}»)${n ? `: se cancelarán ${n === 1 ? "1 clase" : `${n} clases`} solo ese día` : ": no hay clases ese día"}`;
      return propose(ctx, "marcar_festivo", { date, name }, summary, n ? `Clases afectadas: ${classes.join(", ")}.` : "");
    },
  }),
  def({
    name: "reorganizar_semana", kind: "confirmar",
    description: "Pide al planificador de la app un plan para una semana y lo propone para confirmar. modo «pendientes»: coloca lo que está en «Por planificar». «reorganizar»: además recoloca las actividades planificables de la semana aún sin hacer. Nunca mueve clases ni actividades con hora fija.",
    input: z.object({ semana: fecha("Cualquier día de la semana (por defecto la actual)").optional(), modo: z.enum(["pendientes", "reorganizar"]).optional() }),
    run: async (ctx, i) => {
      const week = startOfWeek(checkDate(i.semana) ?? ctx.today);
      const p = await proposePlan(ctx.userId, week, i.modo ?? "pendientes");
      if (!p.ok) return { text: p.error, isError: true };
      const { placements, unplaced } = p.result;
      if (!placements.length) return { text: `El planificador no ha encontrado hueco para nada. ${p.explanation}`, isError: true };
      const title = new Map(p.items.map((x) => [x.id, x.title]));
      const list = placements.map((x) => `«${title.get(x.itemId)}» el ${longDate(x.date).toLowerCase()} a las ${hhmm(x.startMin)}`);
      const summary = `Colocar ${placements.length === 1 ? "1 actividad" : `${placements.length} actividades`} en la semana del ${dayText(week)}: ${list.slice(0, 6).join("; ")}${list.length > 6 ? `; y ${list.length - 6} más` : ""}`;
      const input = { placements: placements.map((x) => ({ activityId: x.itemId, date: x.date, startMin: x.startMin, durationMin: x.durationMin })) };
      const extra = `Plan completo: ${list.join("; ")}.${unplaced.length ? ` Sin hueco: ${unplaced.map((u) => `«${title.get(u.itemId) ?? ""}»${u.reason ? ` (${u.reason})` : ""}`).join(", ")}.` : ""}\nExplicación del planificador: ${p.explanation}`;
      return propose(ctx, "reorganizar_semana", input, summary, extra);
    },
  }),
  def({
    name: "eliminar_objetivo", kind: "confirmar",
    description: "Propone eliminar un objetivo. La persona tiene que confirmarlo.",
    input: z.object({ id: z.string() }),
    run: async (ctx, i) => {
      if (!z.uuid().safeParse(i.id).success) fail("Id de objetivo no válido.");
      const [g] = await db.select().from(goals).where(and(eq(goals.id, i.id), eq(goals.userId, ctx.userId)));
      if (!g) fail("No se ha encontrado ese objetivo.");
      return propose(ctx, "eliminar_objetivo", { id: g!.id }, `Eliminar el objetivo ${LEVEL_LABEL[g!.level as keyof typeof LEVEL_LABEL].toLowerCase()} «${g!.title}»`);
    },
  }),
];

function minutes(m: number) { return durationLabel(Math.max(0, Math.round(m))); }

/** Ejecuta, ya confirmada, una acción guardada. Los servicios vuelven a validarlo todo. */
export async function executeConfirmed(userId: string, tool: string, input: Record<string, unknown>): Promise<CalResult> {
  const s = (k: string) => String(input[k] ?? "");
  switch (tool) {
    case "eliminar_tarea": return deleteTask(userId, s("id"), SOURCE);
    case "eliminar_actividad":
      if (input.activityId) return deleteActivity(userId, s("activityId"), SOURCE);
      if (input.scope === "solo_este") return cancelOccurrence(userId, s("seriesId"), s("date"), null, SOURCE);
      return deleteSeries(userId, s("seriesId"), input.scope === "este_y_siguientes" ? s("date") : null, SOURCE);
    case "marcar_festivo": return markHoliday(userId, s("date"), s("name"), SOURCE);
    case "reorganizar_semana": return applyPlan(userId, (input.placements ?? []) as Parameters<typeof applyPlan>[1], SOURCE);
    case "eliminar_objetivo": return deleteGoal(userId, s("id"), SOURCE);
    case "crear_actividad": return createActivity(userId, input.activity as ActivityInput, SOURCE);
    case "crear_actividad_repetida": return createSeries(userId, input.series as SeriesInput, SOURCE);
    case "mover_actividad":
      if (input.activityId) return updateActivity(userId, s("activityId"), input.patch as ActivityPatch, SOURCE);
      return editOccurrence(userId, input as Parameters<typeof editOccurrence>[1], SOURCE);
    default: return { ok: false, error: "Acción desconocida." };
  }
}

/** Definiciones para la API (JSON Schema generado a partir de la validación). */
export const TOOL_DEFS: Anthropic.Tool[] = TOOLS.map((t) => {
  const js = z.toJSONSchema(t.input, { io: "input" }) as Record<string, unknown>;
  delete js.$schema;
  return { name: t.name, description: t.description, input_schema: js as Anthropic.Tool.InputSchema };
});

export const TOOL_KIND = Object.fromEntries(TOOLS.map((t) => [t.name, t.kind])) as Record<string, Kind>;

export async function runTool(ctx: ToolCtx, name: string, raw: unknown): Promise<ToolOutcome> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { text: `La herramienta «${name}» no existe.`, isError: true };
  const p = t.input.safeParse(raw ?? {});
  if (!p.success) return { text: `Datos no válidos para ${name}: ${p.error.issues.map((x) => `${x.path.join(".") || "entrada"}: ${x.message}`).join("; ")}`, isError: true };
  try {
    return await t.run(ctx, p.data);
  } catch (e) {
    if (e instanceof ToolFail) return { text: e.message, isError: true };
    console.error(`Asistente: fallo en ${name}`, e);
    return { text: "Ha fallado esta operación por un error interno. Díselo a la persona y sugiere hacerlo desde la pantalla correspondiente.", isError: true };
  }
}

