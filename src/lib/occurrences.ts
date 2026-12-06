import { addDays, weekday } from "./dates";

/** Datos mínimos que necesita el motor (independiente de la base de datos, para poder probarlo). */
export type SeriesRule = {
  id: string; title: string; categoryId: string; subjectId: string | null;
  weekdays: number[]; startMin: number; durationMin: number;
  startsOn: string; endsOn: string | null; locked: boolean;
};
export type SeriesException = {
  seriesId: string; originalDate: string; kind: "cancel" | "modify";
  newDate: string | null; newStartMin: number | null; newDurationMin: number | null;
  newTitle: string | null; reason: string | null;
};
export type OneOff = {
  id: string; title: string; categoryId: string; subjectId: string | null;
  kind: "puntual" | "planificable"; date: string | null; startMin: number | null;
  durationMin: number; done: boolean; allDay?: boolean; endDate?: string | null;
};
export type AllDayItem = { id: string; title: string; categoryId: string; date: string; endDate: string };
export type Occurrence = {
  key: string; // "serie@fecha-original" o id de la actividad
  source: "series" | "activity";
  seriesId: string | null; title: string; categoryId: string; subjectId: string | null;
  kind: "recurrente" | "puntual" | "planificable";
  date: string; originalDate: string; startMin: number; durationMin: number;
  locked: boolean; done: boolean; cancelled: boolean; cancelReason: string | null;
  /** Un día de una serie cambiado solo ese día (hora, fecha, duración o título) */
  modified: boolean;
  conflictWith: string[];
};

/** ¿Tiene la serie una ocurrencia en esta fecha (antes de aplicar excepciones)? */
export function seriesOccursOn(s: Pick<SeriesRule, "weekdays" | "startsOn" | "endsOn">, date: string): boolean {
  return s.weekdays.includes(weekday(date)) && date >= s.startsOn && (!s.endsOn || date <= s.endsOn);
}

/**
 * Calcula las ocurrencias con hora entre dos fechas (incluidas).
 * Una ocurrencia movida a otro día aparece en su fecha nueva, aunque su fecha original quede fuera del rango.
 */
export function expandOccurrences(
  from: string, to: string, series: SeriesRule[], exceptions: SeriesException[],
  activities: OneOff[], completions: Set<string>,
): Occurrence[] {
  const exc = new Map(exceptions.map((e) => [`${e.seriesId}@${e.originalDate}`, e]));
  const byId = new Map(series.map((s) => [s.id, s]));
  const out: Occurrence[] = [];
  const build = (s: SeriesRule, date: string): Occurrence => {
    const key = `${s.id}@${date}`;
    const e = exc.get(key);
    return {
      key, source: "series", seriesId: s.id, title: e?.newTitle ?? s.title, categoryId: s.categoryId,
      subjectId: s.subjectId, kind: "recurrente", date: e?.newDate ?? date, originalDate: date,
      startMin: e?.newStartMin ?? s.startMin, durationMin: e?.newDurationMin ?? s.durationMin,
      locked: s.locked, done: completions.has(key), cancelled: e?.kind === "cancel",
      cancelReason: e?.kind === "cancel" ? e.reason : null, modified: e?.kind === "modify", conflictWith: [],
    };
  };
  for (let date = from; date <= to; date = addDays(date, 1)) {
    for (const s of series) if (seriesOccursOn(s, date)) out.push(build(s, date));
  }
  // Ocurrencias de fuera del rango que se han movido dentro
  for (const e of exceptions) {
    if (e.kind !== "modify" || !e.newDate || e.newDate < from || e.newDate > to) continue;
    if (e.originalDate >= from && e.originalDate <= to) continue;
    const s = byId.get(e.seriesId);
    if (s && seriesOccursOn(s, e.originalDate)) out.push(build(s, e.originalDate));
  }
  for (let i = out.length - 1; i >= 0; i--) if (out[i].date < from || out[i].date > to) out.splice(i, 1);
  for (const a of activities) {
    if (a.allDay || !a.date || a.startMin == null || a.date < from || a.date > to) continue;
    out.push({
      key: a.id, source: "activity", seriesId: null, title: a.title, categoryId: a.categoryId,
      subjectId: a.subjectId, kind: a.kind, date: a.date, originalDate: a.date, startMin: a.startMin,
      durationMin: a.durationMin, locked: false, done: a.done, cancelled: false, cancelReason: null, modified: false, conflictWith: [],
    });
  }
  markConflicts(out);
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.startMin - y.startMin));
}

/** Marca los solapes. Las canceladas no cuentan. Nunca se borra nada: solo se marca. */
export function markConflicts(list: Occurrence[]): void {
  const byDate = new Map<string, Occurrence[]>();
  for (const o of list) if (!o.cancelled) byDate.set(o.date, [...(byDate.get(o.date) ?? []), o]);
  for (const day of byDate.values()) {
    for (let i = 0; i < day.length; i++) for (let j = i + 1; j < day.length; j++) {
      const a = day[i], b = day[j];
      if (a.startMin < b.startMin + b.durationMin && b.startMin < a.startMin + a.durationMin) {
        a.conflictWith.push(b.key); b.conflictWith.push(a.key);
      }
    }
  }
}

/** Reparte en carriles las actividades que se solapan, para dibujarlas lado a lado. */
export function layoutLanes(day: Occurrence[]): Map<string, { lane: number; lanes: number }> {
  const res = new Map<string, { lane: number; lanes: number }>();
  const evs = day.filter((o) => !o.cancelled).sort((a, b) => a.startMin - b.startMin || b.durationMin - a.durationMin);
  let cluster: Occurrence[] = [], clusterEnd = -1, laneEnds: number[] = [];
  const flush = () => {
    const n = Math.max(1, ...cluster.map((o) => res.get(o.key)!.lane + 1));
    cluster.forEach((o) => (res.get(o.key)!.lanes = n));
    cluster = []; laneEnds = []; clusterEnd = -1;
  };
  for (const o of evs) {
    if (cluster.length && o.startMin >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= o.startMin);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(0); }
    laneEnds[lane] = o.startMin + o.durationMin;
    res.set(o.key, { lane, lanes: 1 });
    cluster.push(o);
    clusterEnd = Math.max(clusterEnd, o.startMin + o.durationMin);
  }
  if (cluster.length) flush();
  for (const o of day) if (o.cancelled) res.set(o.key, { lane: 0, lanes: 1 });
  return res;
}

/** Actividades de día completo (viajes, festivos) que tocan el rango. */
export function expandAllDay(from: string, to: string, activities: OneOff[]): AllDayItem[] {
  return activities
    .filter((a) => a.allDay && a.date && a.date <= to && (a.endDate ?? a.date) >= from)
    .map((a) => ({ id: a.id, title: a.title, categoryId: a.categoryId, date: a.date!, endDate: a.endDate ?? a.date! }));
}
