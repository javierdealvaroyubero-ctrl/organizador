import { describe, expect, it } from "vitest";
import { expandOccurrences, layoutLanes, type SeriesRule, type OneOff } from "./occurrences";
import { addDays, formatMinutes, startOfWeek, weekday, isISODate } from "./dates";

const rule = (p: Partial<SeriesRule>): SeriesRule => ({
  id: "s1", title: "Matemáticas", categoryId: "c", subjectId: null, weekday: 0, startMin: 510,
  durationMin: 60, startsOn: "2026-09-14", endsOn: "2027-06-18", locked: true, ...p,
});
const act = (p: Partial<OneOff>): OneOff => ({
  id: "a1", title: "Dentista", categoryId: "c", subjectId: null, kind: "puntual", date: "2026-12-07",
  startMin: 540, durationMin: 60, done: false, ...p,
});

describe("fechas", () => {
  it("la semana empieza en lunes", () => {
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30"); // domingo → lunes anterior
    expect(weekday("2026-12-07")).toBe(0);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("formatea horas pasada la medianoche", () => {
    expect(formatMinutes(25 * 60)).toBe("01:00");
    expect(formatMinutes(510)).toBe("08:30");
  });
  it("valida fechas", () => {
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("2026-12-08")).toBe(true);
  });
});

describe("series recurrentes", () => {
  it("se repiten cada semana dentro de su rango", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-20", [rule({})], [], [], new Set());
    expect(occ.map((o) => o.date)).toEqual(["2026-12-07", "2026-12-14"]);
  });
  it("no aparecen fuera de su rango", () => {
    expect(expandOccurrences("2027-06-21", "2027-06-27", [rule({})], [], [], new Set())).toHaveLength(0);
  });
  it("cancelar un día (festivo) no afecta a las demás semanas", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-20", [rule({})], [
      { seriesId: "s1", originalDate: "2026-12-07", kind: "cancel", newDate: null, newStartMin: null, newDurationMin: null, newTitle: null, reason: "Festivo" },
    ], [], new Set());
    expect(occ.find((o) => o.date === "2026-12-07")?.cancelled).toBe(true);
    expect(occ.find((o) => o.date === "2026-12-14")?.cancelled).toBe(false);
  });
  it("modificar una fecha concreta cambia solo esa ocurrencia", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-20", [rule({})], [
      { seriesId: "s1", originalDate: "2026-12-14", kind: "modify", newDate: null, newStartMin: 600, newDurationMin: null, newTitle: null, reason: null },
    ], [], new Set());
    expect(occ.map((o) => o.startMin)).toEqual([510, 600]);
  });
});

describe("conflictos", () => {
  it("detecta solapes y no borra ninguna actividad", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-07", [rule({})], [], [act({ startMin: 540 })], new Set());
    expect(occ).toHaveLength(2);
    expect(occ.every((o) => o.conflictWith.length === 1)).toBe(true);
  });
  it("actividades seguidas no son conflicto", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-07", [rule({})], [], [act({ startMin: 570 })], new Set());
    expect(occ.every((o) => o.conflictWith.length === 0)).toBe(true);
  });
  it("una clase cancelada no genera conflicto", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-07", [rule({})], [
      { seriesId: "s1", originalDate: "2026-12-07", kind: "cancel", newDate: null, newStartMin: null, newDurationMin: null, newTitle: null, reason: null },
    ], [act({ startMin: 540 })], new Set());
    expect(occ.every((o) => o.conflictWith.length === 0)).toBe(true);
  });
  it("coloca los solapes en carriles", () => {
    const occ = expandOccurrences("2026-12-07", "2026-12-07", [rule({})], [], [act({ startMin: 540 })], new Set());
    const lanes = layoutLanes(occ);
    expect([...lanes.values()].map((l) => l.lanes)).toEqual([2, 2]);
  });
});
