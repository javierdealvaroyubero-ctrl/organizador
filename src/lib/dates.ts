// Fechas como cadenas ISO "AAAA-MM-DD" en UTC: evita errores de zona horaria al sumar días.

export const DOW_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const DOW_LONG = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
export const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function addDays(iso: string, n: number): string {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}
/** 0 = lunes … 6 = domingo */
export function weekday(iso: string): number {
  return (parseISO(iso).getUTCDay() + 6) % 7;
}
export function startOfWeek(iso: string): string {
  return addDays(iso, -weekday(iso));
}
export function weekDates(iso: string): string[] {
  const mon = startOfWeek(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}
/** Minutos desde las 00:00 → "HH:MM" (1500 → "01:00") */
export function formatMinutes(m: number): string {
  const v = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
}
export function longDate(iso: string): string {
  const d = parseISO(iso);
  const s = `${DOW_LONG[weekday(iso)]}, ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function weekRangeLabel(iso: string): string {
  const [a, b] = [startOfWeek(iso), addDays(startOfWeek(iso), 6)].map(parseISO);
  const sameMonth = a.getUTCMonth() === b.getUTCMonth();
  return `${a.getUTCDate()}${sameMonth ? "" : " " + MONTHS[a.getUTCMonth()].slice(0, 3)} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()].slice(0, 3)} ${b.getUTCFullYear()}`;
}
/** Fecha de hoy en la zona horaria de Madrid */
export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(now);
}
export function isISODate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && toISO(parseISO(v)) === v;
}
