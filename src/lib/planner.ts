import { longDate, weekday } from "./dates";

/**
 * Planificador semanal determinista (no usa IA): coloca actividades planificables en huecos libres.
 * Respeta el horario fijo y lo ya programado, la disponibilidad, los descansos, el máximo diario,
 * las fechas límite y las prioridades. Si no cabe todo, dice qué falta y por qué.
 * Mismo resultado para los mismos datos: se puede probar y explicar.
 */

export type PlanItem = {
  id: string; title: string; durationMin: number;
  dueDate: string | null; // último día (incluido) en que se puede colocar
  priority: "alta" | "media" | "baja"; subjectId: string | null;
};
export type Busy = { date: string; startMin: number; endMin: number };
export type Window = { weekday: number; startMin: number; endMin: number };
export type PlanInput = {
  dates: string[];
  today: string;
  nowMin: number; // minuto actual: hoy no se planifica en el pasado
  busy: Busy[];
  blockedDates: string[]; // días de viaje: no se planifica nada
  availability: Window[];
  items: PlanItem[];
  breakMin: number;
  maxPerDay: number;
  plannedLoad?: Record<string, number>; // minutos ya planificados ese día (cuentan para el máximo)
};
export type Placement = { itemId: string; date: string; startMin: number; durationMin: number };
export type Unplaced = { itemId: string; reason: string };
export type PlanResult = {
  placements: Placement[];
  unplaced: Unplaced[];
  stats: { neededMin: number; placedMin: number; availableMin: number };
};

type Interval = [number, number];
const STEP = 15;
const PRIO = { alta: 0, media: 1, baja: 2 } as const;

/** Resta intervalos ocupados a intervalos libres. */
function subtract(free: Interval[], [bs, be]: Interval): Interval[] {
  const out: Interval[] = [];
  for (const [s, e] of free) {
    if (be <= s || bs >= e) { out.push([s, e]); continue; }
    if (bs > s) out.push([s, bs]);
    if (be < e) out.push([be, e]);
  }
  return out;
}

const roundUp = (m: number) => Math.ceil(m / STEP) * STEP;

export function freeIntervals(input: PlanInput, date: string): Interval[] {
  if (input.blockedDates.includes(date) || date < input.today) return [];
  let free: Interval[] = input.availability
    .filter((w) => w.weekday === weekday(date))
    .map((w) => [w.startMin, w.endMin] as Interval)
    .sort((a, b) => a[0] - b[0]);
  if (date === input.today) free = subtract(free, [0, roundUp(input.nowMin)]);
  for (const b of input.busy) {
    if (b.date !== date) continue;
    free = subtract(free, [b.startMin - input.breakMin, b.endMin + input.breakMin]);
  }
  return free.filter(([s, e]) => e > s);
}

export function planWeek(input: PlanInput): PlanResult {
  const dates = input.dates.filter((d) => d >= input.today).sort();
  const free = new Map(dates.map((d) => [d, freeIntervals(input, d)]));
  const load = new Map(dates.map((d) => [d, input.plannedLoad?.[d] ?? 0]));
  const subjectsByDay = new Map(dates.map((d) => [d, new Set<string>()]));

  const availableMin = dates.reduce((sum, d) => {
    const f = free.get(d)!.reduce((s, [a, b]) => s + (b - a), 0);
    return sum + Math.max(0, Math.min(f, input.maxPerDay - load.get(d)!));
  }, 0);

  const items = [...input.items].sort((a, b) =>
    (a.dueDate ?? "9999") < (b.dueDate ?? "9999") ? -1 : (a.dueDate ?? "9999") > (b.dueDate ?? "9999") ? 1
      : PRIO[a.priority] - PRIO[b.priority] || b.durationMin - a.durationMin || a.title.localeCompare(b.title));

  const placements: Placement[] = [];
  const unplaced: Unplaced[] = [];

  for (const it of items) {
    const candidates = dates.filter((d) => !it.dueDate || d <= it.dueDate);
    if (!candidates.length) {
      unplaced.push({
        itemId: it.id,
        reason: it.dueDate && it.dueDate < input.today
          ? `La fecha límite (${longDate(it.dueDate).toLowerCase()}) ya ha pasado.`
          : "No quedan días de esta semana antes de su fecha límite.",
      });
      continue;
    }
    let best: { date: string; start: number; score: [number, number, number] } | null = null;
    let anyRoom = false;
    for (const d of candidates) {
      if (load.get(d)! + it.durationMin > input.maxPerDay) continue;
      anyRoom = true;
      const slot = free.get(d)!.find(([s, e]) => roundUp(s) + it.durationMin <= e);
      if (!slot) continue;
      const start = roundUp(slot[0]);
      // Preferir: no repetir asignatura el mismo día, el día con menos carga, y antes.
      const score: [number, number, number] = [it.subjectId && subjectsByDay.get(d)!.has(it.subjectId) ? 1 : 0, load.get(d)!, dates.indexOf(d)];
      if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && (score[1] < best.score[1] || (score[1] === best.score[1] && score[2] < best.score[2])))) {
        best = { date: d, start, score };
      }
    }
    if (!best) {
      const limit = it.dueDate ? ` antes del ${longDate(it.dueDate).toLowerCase()}` : " esta semana";
      unplaced.push({
        itemId: it.id,
        reason: !anyRoom
          ? `Ya se ha llegado al máximo de ${formatHours(input.maxPerDay)} planificadas por día${limit}.`
          : `No hay ningún hueco libre de ${it.durationMin} min${limit}.`,
      });
      continue;
    }
    placements.push({ itemId: it.id, date: best.date, startMin: best.start, durationMin: it.durationMin });
    free.set(best.date, subtract(free.get(best.date)!, [best.start - input.breakMin, best.start + it.durationMin + input.breakMin]));
    load.set(best.date, load.get(best.date)! + it.durationMin);
    if (it.subjectId) subjectsByDay.get(best.date)!.add(it.subjectId);
  }

  return {
    placements: placements.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin)),
    unplaced,
    stats: {
      neededMin: input.items.reduce((s, i) => s + i.durationMin, 0),
      placedMin: placements.reduce((s, p) => s + p.durationMin, 0),
      availableMin,
    },
  };
}

export function formatHours(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}

/** Explicación breve del resultado, para mostrar con la propuesta. */
export function explainPlan(r: PlanResult): string {
  const placed = r.placements.length;
  if (!r.unplaced.length) return `Caben todas: ${placed} ${placed === 1 ? "actividad" : "actividades"} (${formatHours(r.stats.placedMin)}).`;
  const missing = r.stats.neededMin - r.stats.placedMin;
  return `No cabe todo: faltan ${formatHours(missing)} por colocar. Tienes ${formatHours(r.stats.availableMin)} libres y necesitas ${formatHours(r.stats.neededMin)}.`;
}

