import { describe, expect, it } from "vitest";
import { explainPlan, planWeek, type PlanInput, type PlanItem } from "./planner";

// Semana del lunes 4 al domingo 10 de enero de 2027
const DATES = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"];
const EVENINGS = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 16 * 60, endMin: 20 * 60 }));
const item = (o: Partial<PlanItem>): PlanItem => ({ id: o.title ?? "x", title: "x", durationMin: 60, dueDate: null, priority: "media", subjectId: null, ...o });
const base = (o: Partial<PlanInput>): PlanInput => ({
  dates: DATES, today: "2027-01-04", nowMin: 8 * 60, busy: [], blockedDates: [], availability: EVENINGS,
  items: [], breakMin: 15, maxPerDay: 240, ...o,
});

describe("planificador", () => {
  it("coloca en el primer hueco libre del día con menos carga, respetando lo ocupado y el descanso", () => {
    const r = planWeek(base({
      dates: ["2027-01-04"],
      busy: [{ date: "2027-01-04", startMin: 16 * 60, endMin: 17 * 60 }],
      items: [item({ title: "A" })],
    }));
    // Ocupado hasta las 17:00 + 15 min de descanso
    expect(r.placements).toEqual([{ itemId: "A", date: "2027-01-04", startMin: 17 * 60 + 15, durationMin: 60 }]);
  });

  it("reparte entre días y no pone la misma asignatura dos veces el mismo día si puede evitarlo", () => {
    const r = planWeek(base({
      dates: DATES.slice(0, 2),
      items: [item({ title: "Mates 1", subjectId: "m" }), item({ title: "Mates 2", subjectId: "m" }), item({ title: "Historia", subjectId: "h" })],
    }));
    const byDay = (d: string) => r.placements.filter((p) => p.date === d).map((p) => p.itemId).sort();
    expect(byDay("2027-01-04").filter((x) => x.startsWith("Mates"))).toHaveLength(1);
    expect(byDay("2027-01-05").filter((x) => x.startsWith("Mates"))).toHaveLength(1);
    expect(r.unplaced).toEqual([]);
  });

  it("respeta la fecha límite y primero coloca lo más urgente", () => {
    const r = planWeek(base({
      items: [
        item({ title: "Sin prisa", durationMin: 240 }),
        item({ title: "Para el martes", durationMin: 240, dueDate: "2027-01-05" }),
        item({ title: "Para el lunes", durationMin: 240, dueDate: "2027-01-04" }),
      ],
    }));
    const at = (id: string) => r.placements.find((p) => p.itemId === id)?.date;
    expect(at("Para el lunes")).toBe("2027-01-04");
    expect(at("Para el martes")).toBe("2027-01-05");
    expect(at("Sin prisa")).toBe("2027-01-06");
  });

  it("no planifica en el pasado ni en días de viaje", () => {
    const r = planWeek(base({
      today: "2027-01-06", nowMin: 17 * 60 + 5, blockedDates: ["2027-01-07"],
      items: [item({ title: "A", durationMin: 120 }), item({ title: "B", durationMin: 60 })],
    }));
    for (const p of r.placements) {
      expect(p.date >= "2027-01-06").toBe(true);
      expect(p.date).not.toBe("2027-01-07");
      if (p.date === "2027-01-06") expect(p.startMin).toBeGreaterThanOrEqual(17 * 60 + 15);
    }
  });

  it("si no cabe todo, explica qué falta y por qué", () => {
    const r = planWeek(base({
      dates: ["2027-01-04"], maxPerDay: 120,
      items: [item({ title: "Alta", priority: "alta", durationMin: 90 }), item({ title: "Baja", priority: "baja", durationMin: 60 }), item({ title: "Pasada", dueDate: "2027-01-01" })],
    }));
    expect(r.placements.map((p) => p.itemId)).toEqual(["Alta"]);
    expect(Object.fromEntries(r.unplaced.map((u) => [u.itemId, u.reason]))).toEqual({
      Baja: "Ya se ha llegado al máximo de 2 h planificadas por día esta semana.",
      Pasada: "La fecha límite (viernes, 1 de enero) ya ha pasado.",
    });
    expect(explainPlan(r)).toBe("No cabe todo: faltan 2 h por colocar. Tienes 2 h libres y necesitas 3 h 30 min.");
  });

  it("avisa cuando no hay un hueco lo bastante largo", () => {
    const r = planWeek(base({
      dates: ["2027-01-04"], busy: [{ date: "2027-01-04", startMin: 17 * 60, endMin: 18 * 60 }],
      items: [item({ title: "Largo", durationMin: 150 })],
    }));
    expect(r.unplaced[0].reason).toBe("No hay ningún hueco libre de 150 min esta semana.");
  });

  it("es determinista: mismos datos, mismo plan", () => {
    const input = base({ items: [item({ title: "A" }), item({ title: "B", priority: "alta" }), item({ title: "C", durationMin: 30 })] });
    expect(planWeek(input)).toEqual(planWeek(input));
  });
});
