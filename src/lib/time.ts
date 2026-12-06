import { formatMinutes } from "./dates";

/** Valor para <input type="time"> a partir de minutos (1500 → "01:00"). */
export const timeValue = (m: number) => formatMinutes(m);

/**
 * "HH:MM" → minutos. Si el horario visible pasa de medianoche, las horas de madrugada
 * (antes del inicio del día) se interpretan como del mismo día del calendario (00:30 → 1470).
 */
export function parseTime(v: string, dayStartMin: number, dayEndMin: number): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  if (min >= 1440) return null;
  return min < dayStartMin && dayEndMin > 1440 && min + 1440 <= dayEndMin ? min + 1440 : min;
}

export const overlaps = (aStart: number, aDur: number, bStart: number, bDur: number) =>
  aStart < bStart + bDur && bStart < aStart + aDur;

export const DURATIONS = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480];
export const durationLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);

/** Minuto actual en Madrid, en la escala del calendario (madrugada después de medianoche = +1440). */
export function nowInCalendar(dayStartMin: number, now = new Date()): number {
  const p = new Intl.DateTimeFormat("es-ES", { hour: "numeric", minute: "numeric", hour12: false, timeZone: "Europe/Madrid" }).formatToParts(now);
  const v = (Number(p.find((x) => x.type === "hour")!.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")!.value);
  return v < dayStartMin ? v + 1440 : v;
}
