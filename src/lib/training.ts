import { addDays } from "./dates";

/** Lógica pura de entrenamientos (sin base de datos): catálogo, métricas, marcas, recuperación y progreso. */

export const MUSCLE_GROUPS = ["Pecho", "Espalda", "Hombros", "Bíceps", "Tríceps", "Piernas", "Glúteos", "Core", "Cuerpo completo", "Cardio"] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const LEVELS = [
  { id: "principiante", label: "Principiante" }, { id: "intermedio", label: "Intermedio" },
  { id: "avanzado", label: "Avanzado" }, { id: "competicion", label: "Competición" },
] as const;
export type Level = (typeof LEVELS)[number]["id"];
export const levelLabel = (l: string) => LEVELS.find((x) => x.id === l)?.label ?? l;

/** Ejercicios habituales: se añaden a la biblioteca de cada persona la primera vez que entra. */
export const EXERCISE_LIBRARY: { name: string; muscleGroup: MuscleGroup; equipment: string }[] = [
  { name: "Press banca", muscleGroup: "Pecho", equipment: "Barra" },
  { name: "Press inclinado con mancuernas", muscleGroup: "Pecho", equipment: "Mancuernas" },
  { name: "Aperturas con mancuernas", muscleGroup: "Pecho", equipment: "Mancuernas" },
  { name: "Fondos en paralelas", muscleGroup: "Pecho", equipment: "Peso corporal" },
  { name: "Flexiones", muscleGroup: "Pecho", equipment: "Peso corporal" },
  { name: "Cruce de poleas", muscleGroup: "Pecho", equipment: "Polea" },
  { name: "Dominadas", muscleGroup: "Espalda", equipment: "Peso corporal" },
  { name: "Jalón al pecho", muscleGroup: "Espalda", equipment: "Polea" },
  { name: "Remo con barra", muscleGroup: "Espalda", equipment: "Barra" },
  { name: "Remo con mancuerna", muscleGroup: "Espalda", equipment: "Mancuernas" },
  { name: "Remo en polea baja", muscleGroup: "Espalda", equipment: "Polea" },
  { name: "Peso muerto", muscleGroup: "Espalda", equipment: "Barra" },
  { name: "Press militar", muscleGroup: "Hombros", equipment: "Barra" },
  { name: "Press de hombro con mancuernas", muscleGroup: "Hombros", equipment: "Mancuernas" },
  { name: "Elevaciones laterales", muscleGroup: "Hombros", equipment: "Mancuernas" },
  { name: "Pájaros (deltoides posterior)", muscleGroup: "Hombros", equipment: "Mancuernas" },
  { name: "Face pull", muscleGroup: "Hombros", equipment: "Polea" },
  { name: "Curl con barra", muscleGroup: "Bíceps", equipment: "Barra" },
  { name: "Curl con mancuernas", muscleGroup: "Bíceps", equipment: "Mancuernas" },
  { name: "Curl martillo", muscleGroup: "Bíceps", equipment: "Mancuernas" },
  { name: "Extensión de tríceps en polea", muscleGroup: "Tríceps", equipment: "Polea" },
  { name: "Press francés", muscleGroup: "Tríceps", equipment: "Barra" },
  { name: "Fondos entre bancos", muscleGroup: "Tríceps", equipment: "Peso corporal" },
  { name: "Sentadilla", muscleGroup: "Piernas", equipment: "Barra" },
  { name: "Sentadilla goblet", muscleGroup: "Piernas", equipment: "Mancuernas" },
  { name: "Prensa de piernas", muscleGroup: "Piernas", equipment: "Máquina" },
  { name: "Zancadas", muscleGroup: "Piernas", equipment: "Mancuernas" },
  { name: "Extensión de cuádriceps", muscleGroup: "Piernas", equipment: "Máquina" },
  { name: "Curl femoral", muscleGroup: "Piernas", equipment: "Máquina" },
  { name: "Peso muerto rumano", muscleGroup: "Piernas", equipment: "Barra" },
  { name: "Elevación de gemelos", muscleGroup: "Piernas", equipment: "Máquina" },
  { name: "Hip thrust", muscleGroup: "Glúteos", equipment: "Barra" },
  { name: "Puente de glúteos", muscleGroup: "Glúteos", equipment: "Peso corporal" },
  { name: "Plancha", muscleGroup: "Core", equipment: "Peso corporal" },
  { name: "Encogimientos abdominales", muscleGroup: "Core", equipment: "Peso corporal" },
  { name: "Elevación de piernas colgado", muscleGroup: "Core", equipment: "Peso corporal" },
  { name: "Rueda abdominal", muscleGroup: "Core", equipment: "Rueda" },
  { name: "Burpees", muscleGroup: "Cuerpo completo", equipment: "Peso corporal" },
  { name: "Kettlebell swing", muscleGroup: "Cuerpo completo", equipment: "Kettlebell" },
  { name: "Cinta de correr", muscleGroup: "Cardio", equipment: "Máquina" },
  { name: "Bicicleta estática", muscleGroup: "Cardio", equipment: "Máquina" },
  { name: "Remo ergómetro", muscleGroup: "Cardio", equipment: "Máquina" },
];

export type SportMetric = { key: string; label: string; unit: string };

/** Métricas propuestas según el deporte (la persona puede cambiarlas). */
const PRESETS: { match: RegExp; kind?: "gimnasio"; metrics: SportMetric[] }[] = [
  { match: /gimnasio|gym|pesas|musculaci|fuerza|crossfit|calistenia/i, kind: "gimnasio", metrics: [] },
  { match: /correr|running|carrera|atletismo|trail|footing/i, metrics: [{ key: "distancia", label: "Distancia", unit: "km" }, { key: "fc_media", label: "Pulso medio", unit: "ppm" }, { key: "desnivel", label: "Desnivel", unit: "m" }] },
  { match: /bici|ciclismo|mtb|spinning/i, metrics: [{ key: "distancia", label: "Distancia", unit: "km" }, { key: "desnivel", label: "Desnivel", unit: "m" }, { key: "velocidad_media", label: "Velocidad media", unit: "km/h" }] },
  { match: /nataci|nadar|piscina/i, metrics: [{ key: "distancia", label: "Distancia", unit: "m" }, { key: "largos", label: "Largos", unit: "largos" }] },
  { match: /f[uú]tbol|baloncesto|basket|balonmano|voleibol|hockey|rugby|waterpolo/i, metrics: [{ key: "minutos_jugados", label: "Minutos jugados", unit: "min" }, { key: "goles", label: "Goles/puntos", unit: "" }, { key: "asistencias", label: "Asistencias", unit: "" }] },
  { match: /p[aá]del|tenis|b[aá]dminton|squash|ping|pickleball/i, metrics: [{ key: "partidos", label: "Partidos", unit: "" }, { key: "ganados", label: "Ganados", unit: "" }, { key: "sets_ganados", label: "Sets ganados", unit: "" }] },
  { match: /escalada|boulder|rocódromo/i, metrics: [{ key: "vias", label: "Vías/bloques", unit: "" }] },
  { match: /boxeo|kick|artes marciales|judo|karate|taekwondo|mma|jiu/i, metrics: [{ key: "asaltos", label: "Asaltos", unit: "" }] },
  { match: /yoga|pilates|estiramientos|movilidad/i, metrics: [] },
];

export function sportPreset(name: string): { kind: "gimnasio" | "otro"; metrics: SportMetric[] } {
  const p = PRESETS.find((x) => x.match.test(name));
  return { kind: p?.kind ?? "otro", metrics: p?.metrics ?? [] };
}

export function metricKey(label: string): string {
  const k = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return (k || "metrica").slice(0, 40);
}

// ---------- Números ----------
export const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
export function fmt(n: number | null | undefined, decimals = 1): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-ES", { maximumFractionDigits: decimals }).format(n);
}
export const fmtKg = (n: number | null | undefined) => (n == null ? "peso corporal" : `${fmt(n, 2)} kg`);

/** Repetición máxima estimada (fórmula de Epley). Con 1 repetición es el propio peso. */
export function estimate1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export type SetLike = { reps: number; weightKg: number | null };

/** Mejor serie: la de mayor 1RM estimado (o, sin peso, la de más repeticiones). */
export function bestSet<T extends SetLike>(sets: T[]): T | null {
  let best: T | null = null;
  let score = -1;
  for (const s of sets) {
    const sc = s.weightKg ? estimate1RM(s.weightKg, s.reps) * 1000 : s.reps;
    if (sc > score) { score = sc; best = s; }
  }
  return best;
}

export const volume = (sets: SetLike[]) => Math.round(sets.reduce((a, s) => a + s.reps * (s.weightKg ?? 0), 0));

/** Récords que bate una sesión respecto a lo anterior: más peso, más repeticiones con un peso, o mejor 1RM. */
export function newRecords(previous: SetLike[], current: SetLike[]): string[] {
  const out: string[] = [];
  const prevMaxKg = Math.max(0, ...previous.map((s) => s.weightKg ?? 0));
  const curMaxKg = Math.max(0, ...current.map((s) => s.weightKg ?? 0));
  if (!previous.length) return out;
  if (curMaxKg > prevMaxKg) out.push(`más peso: ${fmt(curMaxKg, 2)} kg`);
  const prev1 = Math.max(0, ...previous.map((s) => (s.weightKg ? estimate1RM(s.weightKg, s.reps) : 0)));
  const cur1 = Math.max(0, ...current.map((s) => (s.weightKg ? estimate1RM(s.weightKg, s.reps) : 0)));
  if (cur1 > prev1 && curMaxKg <= prevMaxKg) out.push(`mejor marca estimada: ${fmt(cur1)} kg`);
  if (!curMaxKg && !prevMaxKg) {
    const pr = Math.max(0, ...previous.map((s) => s.reps));
    const cr = Math.max(0, ...current.map((s) => s.reps));
    if (cr > pr) out.push(`más repeticiones: ${cr}`);
  }
  return out;
}

// ---------- Recuperación ----------
export type Recovery = { group: string; lastDate: string | null; days: number | null; status: "fresco" | "recuperando" | "cargado" };

/**
 * Estado orientativo de cada grupo muscular según los días desde que se entrenó:
 * 0–1 días cargado, 2 días recuperando, 3 o más fresco (sin datos: fresco).
 */
export function muscleRecovery(lastByGroup: Map<string, string>, today: string, groups: readonly string[] = MUSCLE_GROUPS.filter((g) => g !== "Cardio")): Recovery[] {
  return groups.map((group) => {
    const last = lastByGroup.get(group) ?? null;
    if (!last) return { group, lastDate: null, days: null, status: "fresco" as const };
    const days = Math.max(0, daysBetween(last, today));
    return { group, lastDate: last, days, status: days <= 1 ? "cargado" as const : days === 2 ? "recuperando" as const : "fresco" as const };
  });
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86_400_000);
}

/** Semanas seguidas (hasta la actual) con al menos una sesión. */
export function weekStreak(sessionDates: string[], currentMonday: string): number {
  const weeks = new Set(sessionDates.map((d) => mondayOf(d)));
  let n = 0;
  let w = currentMonday;
  if (!weeks.has(w)) w = addDays(w, -7); // la semana actual aún puede completarse
  while (weeks.has(w)) { n++; w = addDays(w, -7); }
  return n;
}

export function mondayOf(d: string): string {
  const day = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();
  return addDays(d, -((day + 6) % 7));
}

// ---------- Otras métricas ----------
/** Ritmo por kilómetro («5:24 min/km») a partir de distancia (km) y tiempo (min). */
export function pace(distanceKm: number | null, minutes: number | null): string | null {
  if (!distanceKm || !minutes || distanceKm <= 0) return null;
  const secPerKm = Math.round((minutes * 60) / distanceKm);
  return `${Math.floor(secPerKm / 60)}:${String(secPerKm % 60).padStart(2, "0")} min/km`;
}

/** 95 → «1 h 35 min»; 40 → «40 min». */
export function minutesText(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}

export const INTENSITY = { suave: "Suave", moderada: "Moderada", alta: "Alta" } as const;
export type Intensity = keyof typeof INTENSITY;

/** Aviso que acompaña a todo lo que propone la IA sobre entrenamiento. */
export const COACH_DISCLAIMER = "Orientativo: no sustituye a un entrenador ni a un profesional sanitario. Si tienes dolor, una lesión o alguna condición médica, consulta antes con un profesional y para si algo te duele.";
