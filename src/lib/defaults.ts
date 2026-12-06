export const DEFAULT_CATEGORIES = [
  { key: "colegio", name: "Colegio", color: "#3B82F6" },
  { key: "estudio", name: "Estudio", color: "#8B5CF6" },
  { key: "entreno", name: "Entreno", color: "#10B981" },
  { key: "tarea", name: "Tarea", color: "#F59E0B" },
  { key: "examen", name: "Examen", color: "#EF4444" },
  { key: "viaje", name: "Viaje", color: "#06B6D4" },
  { key: "cita", name: "Cita", color: "#EC4899" },
  { key: "personal", name: "Personal", color: "#64748B" },
  { key: "festivo", name: "Festivo", color: "#9CA3AF" },
] as const;

/** Disponibilidad inicial para el planificador: tardes entre semana y mañana + tarde el fin de semana. */
export const DEFAULT_AVAILABILITY = [
  ...[0, 1, 2, 3, 4].map((weekday) => ({ weekday, startMin: 16 * 60, endMin: 21 * 60 + 30 })),
  ...[5, 6].flatMap((weekday) => [{ weekday, startMin: 10 * 60, endMin: 13 * 60 + 30 }, { weekday, startMin: 16 * 60, endMin: 21 * 60 }]),
];

/** Mezcla un color con blanco o negro (para fondos suaves y texto legible). */
export function mix(hex: string, to: "#ffffff" | "#000000", t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(to);
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export const tint = (hex: string) => mix(hex, "#ffffff", 0.85);
export const ink = (hex: string) => mix(hex, "#000000", 0.55);
