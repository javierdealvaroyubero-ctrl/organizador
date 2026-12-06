import { addDays, MONTHS, parseISO, startOfWeek, toISO, weekRangeLabel } from "./dates";

/**
 * Objetivos: periodos y cálculo del progreso (funciones puras, sin base de datos).
 * El progreso NO se escribe a mano salvo en los objetivos «lo apunto yo»: se calcula con datos reales.
 */

export type GoalLevel = "diario" | "semanal" | "mensual" | "anual";
export type GoalMetric = "manual" | "horas" | "sesiones" | "tareas";
export const LEVELS: GoalLevel[] = ["diario", "semanal", "mensual", "anual"];
export const LEVEL_LABEL: Record<GoalLevel, string> = { diario: "Diario", semanal: "Semanal", mensual: "Mensual", anual: "Anual" };
export const LEVEL_PLURAL: Record<GoalLevel, string> = { diario: "Diarios", semanal: "Semanales", mensual: "Mensuales", anual: "Anuales" };
/** Nivel inmediatamente inferior (para «dividir en objetivos más pequeños»). */
export const LOWER: Record<GoalLevel, GoalLevel | null> = { anual: "mensual", mensual: "semanal", semanal: "diario", diario: null };
export const HIGHER: Record<GoalLevel, GoalLevel | null> = { diario: "semanal", semanal: "mensual", mensual: "anual", anual: null };

/** Primer día del periodo que contiene la fecha. */
export function periodStartOf(level: GoalLevel, date: string): string {
  if (level === "diario") return date;
  if (level === "semanal") return startOfWeek(date);
  if (level === "mensual") return date.slice(0, 7) + "-01";
  return date.slice(0, 4) + "-01-01";
}

/** Último día (incluido) del periodo que empieza en start. */
export function periodEndOf(level: GoalLevel, start: string): string {
  if (level === "diario") return start;
  if (level === "semanal") return addDays(start, 6);
  if (level === "mensual") {
    const d = parseISO(start);
    d.setUTCMonth(d.getUTCMonth() + 1, 1);
    return addDays(toISO(d), -1);
  }
  return start.slice(0, 4) + "-12-31";
}

/** Periodo anterior o siguiente. */
export function shiftPeriod(level: GoalLevel, start: string, n: number): string {
  if (level === "diario") return addDays(start, n);
  if (level === "semanal") return addDays(start, 7 * n);
  const d = parseISO(start);
  if (level === "mensual") d.setUTCMonth(d.getUTCMonth() + n, 1);
  else d.setUTCFullYear(d.getUTCFullYear() + n, 0, 1);
  return toISO(d);
}

/**
 * ¿Puede un objetivo (nivel, inicio) formar parte de este otro? Debe ser de un nivel mayor y sus periodos deben coincidir
 * al menos en parte (una semana entre dos meses puede formar parte de cualquiera de los dos).
 */
export function canContain(parent: { level: GoalLevel; periodStart: string }, level: GoalLevel, start: string): boolean {
  if (LEVELS.indexOf(parent.level) <= LEVELS.indexOf(level)) return false;
  return start <= periodEndOf(parent.level, parent.periodStart) && periodEndOf(level, start) >= parent.periodStart;
}

export function periodLabel(level: GoalLevel, start: string, today?: string): string {
  if (today && periodStartOf(level, today) === start) {
    return { diario: "Hoy", semanal: "Esta semana", mensual: "Este mes", anual: "Este año" }[level];
  }
  const d = parseISO(start);
  if (level === "diario") return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
  if (level === "semanal") return `Semana del ${weekRangeLabel(start)}`;
  if (level === "mensual") return `${MONTHS[d.getUTCMonth()].charAt(0).toUpperCase()}${MONTHS[d.getUTCMonth()].slice(1)} de ${d.getUTCFullYear()}`;
  return `Año ${d.getUTCFullYear()}`;
}

export type GoalRow = {
  id: string; level: GoalLevel; title: string; parentId: string | null; measurable: boolean; target: string | null; unit: string | null;
  metric: GoalMetric; current: string; categoryId: string | null; subjectId: string | null; periodStart: string; done: boolean;
};

/** Datos reales que alimentan el progreso. */
export type GoalFacts = {
  /** Actividades completadas (no canceladas) con su fecha, duración, categoría y asignatura. */
  completed: { date: string; durationMin: number; categoryId: string; subjectId: string | null; goalId?: string | null }[];
  /** Tareas ligadas a objetivos. */
  tasks: { goalId: string; done: boolean }[];
  /** Sesiones de entrenamiento registradas fuera del calendario (Fase 5), por categoría. */
  extraSessions?: { date: string; categoryId: string; durationMin: number }[];
};

export type GoalProgress = {
  /** 0–100 */
  pct: number;
  /** Valor actual y objetivo, si se puede medir */
  value: number | null;
  target: number | null;
  /** Cumplido: marcado a mano o llegó al 100 % */
  achieved: boolean;
  /** Explicación de dónde sale el número */
  source: string;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function metricValue(g: GoalRow, facts: GoalFacts): number {
  const end = periodEndOf(g.level, g.periodStart);
  const inPeriod = (d: string) => d >= g.periodStart && d <= end;
  // Cuenta lo ligado a este objetivo y, si tiene categoría o asignatura, todo lo completado de ellas.
  const matches = (c: { categoryId: string; subjectId?: string | null; goalId?: string | null }) =>
    c.goalId === g.id || (!!(g.categoryId || g.subjectId)
      && (!g.categoryId || c.categoryId === g.categoryId) && (!g.subjectId || c.subjectId === g.subjectId));
  switch (g.metric) {
    case "manual": return Number(g.current) || 0;
    case "horas": {
      const min = facts.completed.filter((c) => inPeriod(c.date) && matches(c)).reduce((a, c) => a + c.durationMin, 0)
        + (g.subjectId ? 0 : (facts.extraSessions ?? []).filter((c) => inPeriod(c.date) && matches(c)).reduce((a, c) => a + c.durationMin, 0));
      return round1(min / 60);
    }
    case "sesiones":
      return facts.completed.filter((c) => inPeriod(c.date) && matches(c)).length
        + (g.subjectId ? 0 : (facts.extraSessions ?? []).filter((c) => inPeriod(c.date) && matches(c)).length);
    case "tareas": return facts.tasks.filter((t) => t.goalId === g.id && t.done).length;
  }
}

const SOURCE: Record<GoalMetric, string> = {
  manual: "Lo apuntas tú.",
  horas: "Horas de actividades completadas en el calendario (y entrenamientos registrados).",
  sesiones: "Actividades completadas en el calendario (y entrenamientos registrados).",
  tareas: "Tareas de este objetivo completadas.",
};

/**
 * Progreso de todos los objetivos. Reglas:
 * - Cuantificable (con meta): valor real / meta.
 * - No cuantificable con objetivos más pequeños: media del progreso de esos objetivos.
 * - No cuantificable sin objetivos más pequeños: cumplido o no.
 * - Marcar «cumplido» a mano siempre cuenta como 100 %.
 * Así, completar un objetivo diario actualiza al momento el semanal, el mensual y el anual de los que forma parte.
 */
export function computeProgress(goals: GoalRow[], facts: GoalFacts): Map<string, GoalProgress> {
  const children = new Map<string, GoalRow[]>();
  for (const g of goals) if (g.parentId) children.set(g.parentId, [...(children.get(g.parentId) ?? []), g]);
  const out = new Map<string, GoalProgress>();
  const visiting = new Set<string>();

  const calc = (g: GoalRow): GoalProgress => {
    const cached = out.get(g.id);
    if (cached) return cached;
    if (visiting.has(g.id)) return { pct: 0, value: null, target: null, achieved: false, source: "" }; // ciclo: no debería pasar
    visiting.add(g.id);
    let res: GoalProgress;
    const target = g.measurable && g.target != null ? Number(g.target) : null;
    if (target && target > 0) {
      const value = metricValue(g, facts);
      const pct = g.done ? 100 : Math.min(100, Math.round((value / target) * 100));
      res = { pct, value, target, achieved: g.done || value >= target, source: SOURCE[g.metric] };
    } else {
      const kids = children.get(g.id) ?? [];
      if (g.done) res = { pct: 100, value: null, target: null, achieved: true, source: "Marcado como cumplido." };
      else if (kids.length) {
        const pct = Math.round(kids.reduce((a, k) => a + calc(k).pct, 0) / kids.length);
        res = { pct, value: kids.filter((k) => calc(k).achieved).length, target: kids.length, achieved: pct >= 100, source: "Media de sus objetivos más pequeños." };
      } else res = { pct: 0, value: null, target: null, achieved: false, source: "Márcalo cuando lo cumplas." };
    }
    visiting.delete(g.id);
    out.set(g.id, res);
    return res;
  };
  for (const g of goals) calc(g);
  return out;
}

/** Texto corto del valor: «3 de 10 h», «2 de 4 sesiones», «1 de 3 objetivos». */
export function progressText(g: Pick<GoalRow, "unit" | "metric">, p: GoalProgress): string {
  if (p.value == null || p.target == null) return p.achieved ? "Cumplido" : "Pendiente";
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("es-ES", { maximumFractionDigits: 1 }));
  const unit = p.source.startsWith("Media") ? "objetivos" : (g.unit || (g.metric === "horas" ? "h" : g.metric === "tareas" ? "tareas" : g.metric === "sesiones" ? "sesiones" : ""));
  return `${fmt(p.value)} de ${fmt(p.target)}${unit ? " " + unit : ""}`;
}
