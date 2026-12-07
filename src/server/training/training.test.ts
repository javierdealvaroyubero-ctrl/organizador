import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeDb, db, schema } from "@/db";
import { getUserId } from "@/lib/data";
import { goalsWithProgress } from "@/lib/goal-data";
import { getExerciseStats, getPlannedTraining, getSessions } from "@/lib/training-data";
import { bestSet, estimate1RM, muscleRecovery, newRecords, pace, sportPreset, weekStreak } from "@/lib/training";
import { undoChange } from "../changes";
import { createGoal } from "../goals";
import type { CalResult } from "../calendar";
import {
  createRoutine, createSport, deleteSession, deleteSport, ensureExerciseLibrary, logSession, scheduleTraining, updateExercise, updateSession,
} from "./service";

// Semana lejana para no cruzarse con otras pruebas: lunes 7 de junio de 2027
const MON = "2027-06-07";
let userId = "";
function ok<T extends CalResult>(r: T) {
  if (!r.ok) throw new Error((r as { error: string }).error);
  return r as Extract<T, { ok: true }>;
}
const ex = async (name: string) => (await db.select().from(schema.exercises).where(and(eq(schema.exercises.userId, userId), eq(schema.exercises.name, name))))[0].id;

beforeAll(async () => {
  userId = await getUserId();
  await ensureExerciseLibrary(userId);
});
afterAll(async () => { await closeDb(); });

describe("lógica de entrenamiento", () => {
  it("1RM estimado, mejor serie y récords", () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(60, 10)).toBe(80);
    expect(bestSet([{ reps: 10, weightKg: 60 }, { reps: 3, weightKg: 75 }])).toEqual({ reps: 3, weightKg: 75 });
    expect(newRecords([], [{ reps: 8, weightKg: 60 }])).toEqual([]); // sin historial no hay récord que batir
    expect(newRecords([{ reps: 8, weightKg: 60 }], [{ reps: 8, weightKg: 62.5 }])).toEqual(["más peso: 62,5 kg"]);
    expect(newRecords([{ reps: 8, weightKg: 60 }], [{ reps: 10, weightKg: 60 }])[0]).toMatch(/mejor marca estimada/);
    expect(newRecords([{ reps: 8, weightKg: null }], [{ reps: 10, weightKg: null }])).toEqual(["más repeticiones: 10"]);
  });

  it("ritmo, racha, recuperación y métricas propuestas", () => {
    expect(pace(5, 27)).toBe("5:24 min/km");
    expect(pace(0, 30)).toBeNull();
    expect(weekStreak(["2027-06-01", "2027-05-26", "2027-05-18"], "2027-06-07")).toBe(3);
    expect(weekStreak(["2027-06-08", "2027-05-26"], "2027-06-07")).toBe(1);
    const rec = muscleRecovery(new Map([["Pecho", "2027-06-07"], ["Piernas", "2027-06-05"], ["Espalda", "2027-06-02"]]), "2027-06-07");
    expect(rec.find((r) => r.group === "Pecho")?.status).toBe("cargado");
    expect(rec.find((r) => r.group === "Piernas")?.status).toBe("recuperando");
    expect(rec.find((r) => r.group === "Espalda")?.status).toBe("fresco");
    expect(sportPreset("Gimnasio").kind).toBe("gimnasio");
    expect(sportPreset("Salir a correr").metrics.map((m) => m.key)).toContain("distancia");
    expect(sportPreset("Pádel").metrics.map((m) => m.key)).toContain("partidos");
  });
});

describe("servicio de entrenamientos", () => {
  it("registra series, detecta récords, marca el entreno del calendario como hecho y se puede deshacer", async () => {
    const gym = ok(await createSport(userId, { name: `Gym prueba ${Date.now()}`, kind: "gimnasio", level: "intermedio" }));
    const bench = await ex("Press banca"), row = await ex("Remo con barra");
    const routine = ok(await createRoutine(userId, { sportId: gym.id!, name: "Torso", items: [
      { exerciseId: bench, sets: 3, repsMin: 6, repsMax: 8, weightKg: 50, restSec: 120 },
      { exerciseId: row, sets: 3, repsMin: 8, repsMax: 10, weightKg: null, restSec: 90 },
    ] }));
    const sched = ok(await scheduleTraining(userId, { sportId: gym.id!, routineId: routine.id!, weekdays: [0], startMin: 18 * 60, durationMin: 75, startsOn: MON }));
    const planned = await getPlannedTraining(userId, MON, MON);
    const occ = planned.find((p) => p.key === `${sched.id}@${MON}`)!;
    expect(occ).toMatchObject({ sportId: gym.id, routineId: routine.id, done: false, logged: null });

    // Primera sesión (sin historial: sin récords)
    const first = ok(await logSession(userId, { sportId: gym.id!, routineId: routine.id!, date: MON, durationMin: 70, effort: 7, sets: [
      { exerciseId: bench, reps: 8, weightKg: 50 }, { exerciseId: bench, reps: 8, weightKg: 50 }, { exerciseId: row, reps: 10, weightKg: 40 },
    ], occurrenceKey: occ.key }));
    expect(first.message).toBe("Entrenamiento registrado.");
    const after = (await getPlannedTraining(userId, MON, MON)).find((p) => p.key === occ.key)!;
    expect(after.done).toBe(true);
    expect(after.logged).toBe(first.id);

    // Segunda: más peso en press banca → récord
    const second = ok(await logSession(userId, { sportId: gym.id!, date: "2027-06-09", durationMin: 60, sets: [{ exerciseId: bench, reps: 6, weightKg: 55 }] }));
    expect(second.message).toContain("¡Récord! Press banca: más peso: 55 kg");
    const stats = (await getExerciseStats(userId)).find((s) => s.exerciseId === bench)!;
    expect(stats.best?.kg).toBe(55);

    // Editar y deshacer el borrado: vuelve con sus series
    ok(await updateSession(userId, second.id!, { sportId: gym.id!, date: "2027-06-09", durationMin: 65, sets: [{ exerciseId: bench, reps: 7, weightKg: 55 }, { exerciseId: bench, reps: 6, weightKg: 55 }] }));
    const del = ok(await deleteSession(userId, second.id!));
    expect((await getSessions(userId, { ids: [second.id!] })).length).toBe(0);
    expect((await undoChange(userId, del.changeId!)).ok).toBe(true);
    const back = (await getSessions(userId, { ids: [second.id!] }))[0];
    expect(back.durationMin).toBe(65);
    expect(back.sets.map((s) => s.reps)).toEqual([7, 6]);

    // Marca objetivo del ejercicio
    ok(await updateExercise(userId, bench, { targetKg: 70, targetReps: 5 }));
    expect((await getExerciseStats(userId)).find((s) => s.exerciseId === bench)?.targetKg).toBe(70);

    // Borrar el deporte borra su historial (con confirmación en la interfaz; no se deshace)
    ok(await deleteSport(userId, gym.id!));
    expect((await getSessions(userId, { sportId: gym.id! })).length).toBe(0);
  });

  it("valida: métricas del deporte, series solo en gimnasio y deporte ajeno", async () => {
    const run = ok(await createSport(userId, { name: `Correr prueba ${Date.now()}`, kind: "otro", metrics: [{ key: "distancia", label: "Distancia", unit: "km" }] }));
    expect(await logSession(userId, { sportId: run.id!, date: MON, durationMin: 30, metrics: { goles: 1 } })).toEqual({ ok: false, error: "Hay una métrica que no es de este deporte." });
    const bench = await ex("Press banca");
    expect((await logSession(userId, { sportId: run.id!, date: MON, durationMin: 30, sets: [{ exerciseId: bench, reps: 5, weightKg: 40 }] })).ok).toBe(false);
    expect(await logSession(userId, { sportId: "00000000-0000-0000-0000-000000000000", date: MON, durationMin: 30 })).toEqual({ ok: false, error: "No se ha encontrado el deporte." });
    expect((await logSession(userId, { sportId: run.id!, date: MON, durationMin: 0 })).ok).toBe(false);
    ok(await deleteSport(userId, run.id!));
  });

  it("las sesiones sueltas cuentan en los objetivos de Entreno (las del calendario no se cuentan dos veces)", async () => {
    const W = "2027-07-05";
    const [entreno] = await db.select().from(schema.categories).where(and(eq(schema.categories.userId, userId), eq(schema.categories.key, "entreno")));
    const goal = ok(await createGoal(userId, { level: "semanal", date: W, title: "Entrenar 3 veces", measurable: true, metric: "sesiones", target: 3, categoryId: entreno.id }));
    const sp = ok(await createSport(userId, { name: `Natación prueba ${Date.now()}`, kind: "otro" }));
    const sched = ok(await scheduleTraining(userId, { sportId: sp.id!, weekdays: [1], startMin: 17 * 60, durationMin: 60, startsOn: W }));
    ok(await logSession(userId, { sportId: sp.id!, date: "2027-07-06", durationMin: 60, occurrenceKey: `${sched.id}@2027-07-06` }));
    ok(await logSession(userId, { sportId: sp.id!, date: "2027-07-08", durationMin: 45 }));
    const p = (await goalsWithProgress(userId, (g) => g.id === goal.id)).picked[0].progress;
    expect(p.value).toBe(2);
    ok(await deleteSport(userId, sp.id!));
  });
});
