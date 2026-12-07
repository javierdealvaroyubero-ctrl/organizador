import "server-only";
import { and, desc, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Registro de cambios con «deshacer».
 * Antes de tocar una fila se guarda cómo estaba; al deshacer se restauran las filas en orden inverso.
 * Lo usan la interfaz y, en la Fase 6, las herramientas del asistente (que nunca escriben SQL directo).
 */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Row = Record<string, unknown>;

const TABLES = {
  activities: schema.activities,
  recurringSeries: schema.recurringSeries,
  seriesExceptions: schema.seriesExceptions,
  seriesCompletions: schema.seriesCompletions,
  tasks: schema.tasks,
  goals: schema.goals,
  subjects: schema.subjects,
  topics: schema.topics,
  examTopics: schema.examTopics,
  sports: schema.sports,
  exercises: schema.exercises,
  routines: schema.routines,
  routineExercises: schema.routineExercises,
  workoutSessions: schema.workoutSessions,
  sessionSets: schema.sessionSets,
} as const;
export type TableName = keyof typeof TABLES;

/** Clave de una fila: { id } o, en tablas sin id, sus columnas únicas ({ seriesId, originalDate }, { activityId, topicId }). */
export type Entry = { table: TableName; key: Record<string, string>; before: Row | null };

const TIMESTAMPS = ["createdAt", "doneAt", "updatedAt", "completedAt", "resolvedAt", "appliedAt"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const col = (table: TableName, name: string) => (TABLES[table] as any)[name];
const where = (table: TableName, key: Record<string, string>) =>
  and(...Object.entries(key).map(([k, v]) => eq(col(table, k), v)));

function revive(row: Row): Row {
  const out = { ...row };
  for (const k of TIMESTAMPS) if (typeof out[k] === "string") out[k] = new Date(out[k] as string);
  return out;
}

export class Recorder {
  readonly entries: Entry[] = [];
  constructor(readonly tx: Tx) {}

  /** Guarda el estado actual de una fila antes de modificarla o borrarla. */
  async before(table: TableName, key: Record<string, string>) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await this.tx.select().from(TABLES[table] as any).where(where(table, key));
    this.entries.push({ table, key, before: (rows[0] as Row) ?? null });
  }

  /** Anota una fila recién creada (deshacer = borrarla). */
  created(table: TableName, key: Record<string, string>) {
    this.entries.push({ table, key, before: null });
  }

  /** Escribe el cambio en el registro. Devuelve su id (o null si no hubo cambios). */
  async commit(userId: string, summary: string, source = "usuario"): Promise<string | null> {
    if (!this.entries.length) return null;
    const [row] = await this.tx.insert(schema.changeLog)
      .values({ userId, summary, source, entries: this.entries })
      .returning({ id: schema.changeLog.id });
    return row.id;
  }
}

const sameKey = (a: Entry, b: Entry) =>
  a.table === b.table && JSON.stringify(a.key) === JSON.stringify(b.key);

export type UndoResult = { ok: true; summary: string } | { ok: false; error: string };

export async function undoChange(userId: string, changeId: string): Promise<UndoResult> {
  return db.transaction(async (tx) => {
    const [log] = await tx.select().from(schema.changeLog)
      .where(and(eq(schema.changeLog.id, changeId), eq(schema.changeLog.userId, userId)));
    if (!log) return { ok: false, error: "No se ha encontrado ese cambio." };
    if (log.undoneAt) return { ok: false, error: "Ese cambio ya se había deshecho." };
    const entries = log.entries as Entry[];

    // No se deshace un cambio si otro posterior tocó las mismas filas: se perdería ese trabajo.
    // Se compara en la base de datos: la hora guardada tiene microsegundos y la de JavaScript, solo milisegundos.
    const later = await tx.select().from(schema.changeLog).where(and(
      eq(schema.changeLog.userId, userId), isNull(schema.changeLog.undoneAt), ne(schema.changeLog.id, changeId),
      gte(schema.changeLog.createdAt, sql`(select created_at from change_log where id = ${changeId})`),
    ));
    if (later.some((l) => (l.entries as Entry[]).some((e) => entries.some((x) => sameKey(e, x))))) {
      return { ok: false, error: "Después se hicieron otros cambios sobre lo mismo. Deshaz primero los más recientes." };
    }

    for (const e of [...entries].reverse()) {
      const t = TABLES[e.table];
      if (!e.before) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await tx.delete(t as any).where(where(e.table, e.key));
        continue;
      }
      const row = revive(e.before);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const exists = await tx.select().from(t as any).where(where(e.table, e.key));
      // Se actualiza en vez de borrar y volver a crear: borrar una serie borraría sus excepciones.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (exists.length) await tx.update(t as any).set(row).where(where(e.table, e.key));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      else await tx.insert(t as any).values(row);
    }
    await tx.update(schema.changeLog).set({ undoneAt: new Date() }).where(eq(schema.changeLog.id, changeId));
    return { ok: true, summary: log.summary };
  });
}

export async function recentChanges(userId: string, limit = 20) {
  return db.select({ id: schema.changeLog.id, summary: schema.changeLog.summary, source: schema.changeLog.source, createdAt: schema.changeLog.createdAt, undoneAt: schema.changeLog.undoneAt })
    .from(schema.changeLog).where(eq(schema.changeLog.userId, userId)).orderBy(desc(schema.changeLog.createdAt)).limit(limit);
}
