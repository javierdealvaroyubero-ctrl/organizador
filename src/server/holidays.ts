import "server-only";
import { and, eq, inArray, isNotNull, like } from "drizzle-orm";
import { schema } from "@/db";
import { addDays } from "@/lib/dates";
import { seriesOccursOn } from "@/lib/occurrences";
import type { Recorder, Tx } from "./changes";

/**
 * Festivos: un festivo cancela SOLO las clases (categoría «Colegio») de sus días.
 * Las cancelaciones llevan el motivo «Festivo: …» para poder quitarlas al borrar o mover el festivo.
 * Se usan desde los servicios del calendario (con registro para deshacer) y al cargar la demo (sin registro).
 */
const { activities, categories, recurringSeries, seriesExceptions } = schema;
const MAX_DAYS = 62;

/** Cada día de un festivo (también los de varios días), como máximo dos meses. */
export function holidayDays(date: string, endDate: string | null): string[] {
  const out: string[] = [];
  for (let d = date; out.length < MAX_DAYS && d <= (endDate ?? date); d = addDays(d, 1)) out.push(d);
  return out;
}

async function categoryId(tx: Tx, userId: string, key: string) {
  const [c] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, userId), eq(categories.key, key)));
  return c?.id;
}

/** Todos los días festivos del usuario: día → nombre del festivo. */
export async function holidayMap(tx: Tx, userId: string): Promise<Map<string, string>> {
  const fest = await categoryId(tx, userId, "festivo");
  const map = new Map<string, string>();
  if (!fest) return map;
  const rows = await tx.select({ title: activities.title, date: activities.date, endDate: activities.endDate }).from(activities)
    .where(and(eq(activities.userId, userId), eq(activities.categoryId, fest), eq(activities.allDay, true), isNotNull(activities.date)));
  for (const r of rows) for (const d of holidayDays(r.date!, r.endDate)) if (!map.has(d)) map.set(d, r.title);
  return map;
}

/**
 * Cancela las clases que caen en esos días (día → nombre del festivo). Un día ya cancelado no se toca.
 * Con `seriesIds`, solo esas series. Devuelve cuántas clases ha cancelado.
 */
export async function cancelClassesOn(tx: Tx, userId: string, days: Map<string, string>, opts: { rec?: Recorder; seriesIds?: string[] } = {}): Promise<number> {
  if (!days.size || opts.seriesIds?.length === 0) return 0;
  const school = await categoryId(tx, userId, "colegio");
  if (!school) return 0;
  const conds = [eq(recurringSeries.userId, userId), eq(recurringSeries.categoryId, school)];
  if (opts.seriesIds) conds.push(inArray(recurringSeries.id, opts.seriesIds));
  const series = await tx.select().from(recurringSeries).where(and(...conds));
  if (!series.length) return 0;
  const existing = await tx.select().from(seriesExceptions)
    .where(and(inArray(seriesExceptions.seriesId, series.map((s) => s.id)), inArray(seriesExceptions.originalDate, [...days.keys()])));
  let n = 0;
  for (const s of series) {
    for (const [date, label] of days) {
      if (!seriesOccursOn(s, date)) continue;
      const exc = existing.find((e) => e.seriesId === s.id && e.originalDate === date);
      if (exc?.kind === "cancel") continue;
      const reason = `Festivo: ${label}`.slice(0, 300);
      if (exc) {
        await opts.rec?.before("seriesExceptions", { id: exc.id });
        await tx.update(seriesExceptions).set({ kind: "cancel", reason, newDate: null, newStartMin: null, newDurationMin: null, newTitle: null }).where(eq(seriesExceptions.id, exc.id));
      } else {
        const [row] = await tx.insert(seriesExceptions).values({ seriesId: s.id, originalDate: date, kind: "cancel", reason }).returning({ id: seriesExceptions.id });
        opts.rec?.created("seriesExceptions", { id: row.id });
      }
      n++;
    }
  }
  return n;
}

/** Quita las cancelaciones por festivo de esos días: las clases vuelven. Devuelve cuántas. */
export async function restoreClassesOn(tx: Tx, userId: string, days: string[], rec?: Recorder): Promise<number> {
  if (!days.length) return 0;
  const exc = await tx.select({ id: seriesExceptions.id }).from(seriesExceptions)
    .innerJoin(recurringSeries, eq(recurringSeries.id, seriesExceptions.seriesId))
    .where(and(eq(recurringSeries.userId, userId), inArray(seriesExceptions.originalDate, days), eq(seriesExceptions.kind, "cancel"), like(seriesExceptions.reason, "Festivo%")));
  for (const e of exc) {
    await rec?.before("seriesExceptions", { id: e.id });
    await tx.delete(seriesExceptions).where(eq(seriesExceptions.id, e.id));
  }
  return exc.length;
}

/** Tras quitar o mover festivos: vuelve a cancelar las clases de los días que siguen siendo festivo. */
export async function reapplyHolidays(tx: Tx, userId: string, days: string[], rec?: Recorder): Promise<number> {
  const all = await holidayMap(tx, userId);
  const still = new Map([...all].filter(([d]) => days.includes(d)));
  return cancelClassesOn(tx, userId, still, { rec });
}
