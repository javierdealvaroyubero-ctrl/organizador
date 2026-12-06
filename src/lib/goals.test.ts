import { describe, expect, it } from "vitest";
import { computeProgress, periodEndOf, periodStartOf, progressText, shiftPeriod, type GoalFacts, type GoalRow } from "./goals";

const base: GoalRow = {
  id: "x", level: "semanal", title: "", parentId: null, measurable: false, target: null, unit: null,
  metric: "manual", current: "0", categoryId: null, subjectId: null, periodStart: "2026-12-07", done: false,
};
const g = (o: Partial<GoalRow>): GoalRow => ({ ...base, ...o });
const noFacts: GoalFacts = { completed: [], tasks: [] };

describe("periodos", () => {
  it("calcula el inicio y el fin de cada periodo", () => {
    expect(periodStartOf("semanal", "2026-12-10")).toBe("2026-12-07");
    expect(periodEndOf("semanal", "2026-12-07")).toBe("2026-12-13");
    expect(periodStartOf("mensual", "2026-02-17")).toBe("2026-02-01");
    expect(periodEndOf("mensual", "2026-02-01")).toBe("2026-02-28");
    expect(periodEndOf("mensual", "2028-02-01")).toBe("2028-02-29");
    expect(periodEndOf("anual", "2026-01-01")).toBe("2026-12-31");
    expect(shiftPeriod("mensual", "2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftPeriod("anual", "2026-01-01", -1)).toBe("2025-01-01");
  });
});

describe("progreso", () => {
  it("horas: solo cuenta lo completado de esa categoría y asignatura, dentro de la semana", () => {
    const goal = g({ id: "h", measurable: true, target: "10", metric: "horas", categoryId: "estudio", subjectId: "mates" });
    const facts: GoalFacts = {
      tasks: [],
      completed: [
        { date: "2026-12-08", durationMin: 90, categoryId: "estudio", subjectId: "mates" },
        { date: "2026-12-09", durationMin: 60, categoryId: "estudio", subjectId: "mates" },
        { date: "2026-12-09", durationMin: 60, categoryId: "estudio", subjectId: "historia" }, // otra asignatura
        { date: "2026-12-14", durationMin: 120, categoryId: "estudio", subjectId: "mates" }, // otra semana
        { date: "2026-12-10", durationMin: 60, categoryId: "entreno", subjectId: null }, // otra categoría
      ],
    };
    const p = computeProgress([goal], facts).get("h")!;
    expect(p.value).toBe(2.5);
    expect(p.pct).toBe(25);
    expect(progressText(goal, p)).toBe("2,5 de 10 h");
  });

  it("sesiones y tareas cuentan lo completado", () => {
    const ses = g({ id: "s", measurable: true, target: "4", metric: "sesiones", categoryId: "entreno", unit: "entrenos" });
    const tar = g({ id: "t", measurable: true, target: "3", metric: "tareas" });
    const facts: GoalFacts = {
      completed: [{ date: "2026-12-07", durationMin: 60, categoryId: "entreno", subjectId: null }, { date: "2026-12-12", durationMin: 90, categoryId: "entreno", subjectId: null }],
      tasks: [{ goalId: "t", done: true }, { goalId: "t", done: false }, { goalId: "otro", done: true }],
      extraSessions: [{ date: "2026-12-09", categoryId: "entreno", durationMin: 60 }],
    };
    const m = computeProgress([ses, tar], facts);
    expect(m.get("s")!.value).toBe(3);
    expect(m.get("s")!.pct).toBe(75);
    expect(m.get("t")!.value).toBe(1);
  });

  it("completar un objetivo diario sube el semanal, el mensual y el anual", () => {
    const anual = g({ id: "a", level: "anual", periodStart: "2026-01-01" });
    const mensual = g({ id: "m", level: "mensual", periodStart: "2026-12-01", parentId: "a" });
    const semanal = g({ id: "s", parentId: "m" });
    const d1 = g({ id: "d1", level: "diario", periodStart: "2026-12-07", parentId: "s" });
    const d2 = g({ id: "d2", level: "diario", periodStart: "2026-12-08", parentId: "s" });
    let m = computeProgress([anual, mensual, semanal, d1, d2], noFacts);
    expect(m.get("a")!.pct).toBe(0);
    m = computeProgress([anual, mensual, semanal, { ...d1, done: true }, d2], noFacts);
    expect(m.get("s")!.pct).toBe(50);
    expect(m.get("m")!.pct).toBe(50);
    expect(m.get("a")!.pct).toBe(50);
    m = computeProgress([anual, mensual, semanal, { ...d1, done: true }, { ...d2, done: true }], noFacts);
    expect(m.get("a")!.achieved).toBe(true);
  });

  it("un objetivo cuantificable cuenta en su padre por su porcentaje real", () => {
    const padre = g({ id: "p", level: "mensual", periodStart: "2026-12-01" });
    const hijo = g({ id: "h", parentId: "p", measurable: true, target: "4", metric: "manual", current: "1" });
    const otro = g({ id: "o", parentId: "p", done: true });
    const m = computeProgress([padre, hijo, otro], noFacts);
    expect(m.get("h")!.pct).toBe(25);
    expect(m.get("p")!.pct).toBe(63); // (25 + 100) / 2
  });

  it("sin categoría ni asignatura solo cuenta lo ligado al objetivo", () => {
    const goal = g({ id: "libre", measurable: true, target: "2", metric: "horas" });
    const facts: GoalFacts = {
      tasks: [],
      completed: [
        { date: "2026-12-08", durationMin: 60, categoryId: "cita", subjectId: null }, // no ligada
        { date: "2026-12-09", durationMin: 30, categoryId: "estudio", subjectId: null, goalId: "libre" },
      ],
    };
    expect(computeProgress([goal], facts).get("libre")!.value).toBe(0.5);
  });

  it("marcar cumplido a mano cuenta como 100 % aunque falte valor", () => {
    const goal = g({ id: "x", measurable: true, target: "10", metric: "manual", current: "3", done: true });
    expect(computeProgress([goal], noFacts).get("x")!.pct).toBe(100);
  });

  it("no se cuelga si por error hay un ciclo", () => {
    const a = g({ id: "a", parentId: "b" });
    const b = g({ id: "b", parentId: "a" });
    expect(() => computeProgress([a, b], noFacts)).not.toThrow();
  });
});
