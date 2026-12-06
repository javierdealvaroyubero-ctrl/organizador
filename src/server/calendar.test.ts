import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeDb, db, schema } from "@/db";
import { getAllDay, getOccurrences, getUserId } from "@/lib/data";
import {
  applyPlan, cancelOccurrence, createActivity, createSeries, deleteActivity, deleteSeries, editOccurrence,
  markHoliday, restoreOccurrence, setDone, updateActivity, type CalResult,
} from "./calendar";
import { undoChange } from "./changes";

// Semana de pruebas: lunes 4 de enero de 2027
const MON = "2027-01-04", TUE = "2027-01-05", WED = "2027-01-06", THU = "2027-01-07";
const NEXT_MON = "2027-01-11";
let userId = "";
const cat: Record<string, string> = {};

function ok(r: CalResult) {
  if (!r.ok) throw new Error(r.error);
  return r;
}
const occ = (from: string, to = from) => getOccurrences(userId, from, to);

beforeAll(async () => {
  userId = await getUserId();
  const cats = await db.select().from(schema.categories).where(eq(schema.categories.userId, userId));
  for (const c of cats) cat[c.key] = c.id;
});
afterAll(async () => { await closeDb(); });

describe("usuario inicial", () => {
  it("se crea con categorías (incluido Festivo) y disponibilidad para planificar", async () => {
    expect(Object.keys(cat)).toContain("festivo");
    const av = await db.select().from(schema.availability).where(eq(schema.availability.userId, userId));
    expect(av.length).toBeGreaterThan(0);
  });
});

describe("actividades puntuales", () => {
  it("valida los datos y explica el error", async () => {
    const r = await createActivity(userId, { title: "  ", categoryId: cat.cita, date: MON, startMin: 600 });
    expect(r).toEqual({ ok: false, error: "Escribe un título." });
    const r2 = await createActivity(userId, { title: "Sin hora", categoryId: cat.cita, date: MON });
    expect(r2.ok).toBe(false);
    const r3 = await createActivity(userId, { title: "Categoría ajena", categoryId: "00000000-0000-4000-8000-000000000000", date: MON, startMin: 600 });
    expect(r3).toEqual({ ok: false, error: "Categoría no válida." });
  });

  it("un solape se guarda y se avisa; no se borra ni se mueve nada", async () => {
    const a = ok(await createActivity(userId, { title: "Médico", categoryId: cat.cita, date: MON, startMin: 600, durationMin: 60 }));
    expect(a.conflicts).toEqual([]);
    const b = ok(await createActivity(userId, { title: "Llamada", categoryId: cat.personal, date: MON, startMin: 630, durationMin: 30 }));
    expect(b.conflicts.map((c) => c.title)).toEqual(["Médico"]);
    const day = await occ(MON);
    expect(day.map((o) => o.title).sort()).toEqual(["Llamada", "Médico"]);
    expect(day.find((o) => o.title === "Médico")!.startMin).toBe(600);
  });

  it("mover y cambiar la duración; deshacer lo devuelve a como estaba", async () => {
    const a = ok(await createActivity(userId, { title: "Lectura", categoryId: cat.personal, date: TUE, startMin: 1200, durationMin: 30 }));
    const m = ok(await updateActivity(userId, a.id!, { date: WED, startMin: 1260, durationMin: 45 }));
    expect(m.message).toContain("Movida «Lectura»");
    let w = await occ(TUE, WED);
    expect(w.find((o) => o.key === a.id)).toMatchObject({ date: WED, startMin: 1260, durationMin: 45 });
    ok({ ...(await undoChange(userId, m.changeId!)), changeId: null, conflicts: [], message: "" } as CalResult);
    w = await occ(TUE, WED);
    expect(w.find((o) => o.key === a.id)).toMatchObject({ date: TUE, startMin: 1200, durationMin: 30 });
  });

  it("un cambio parcial no pisa los demás campos", async () => {
    const a = ok(await createActivity(userId, { title: "Repaso", categoryId: cat.estudio, kind: "planificable", date: THU, startMin: 1000, durationMin: 50, priority: "alta" }));
    ok(await updateActivity(userId, a.id!, { title: "Repaso final" }));
    const [row] = await db.select().from(schema.activities).where(eq(schema.activities.id, a.id!));
    expect(row).toMatchObject({ title: "Repaso final", kind: "planificable", date: THU, startMin: 1000, durationMin: 50, priority: "alta" });
  });

  it("borrar una actividad conserva sus tareas; deshacer recupera también el vínculo", async () => {
    const a = ok(await createActivity(userId, { title: "Trabajo", categoryId: cat.tarea, date: THU, startMin: 600 }));
    const [t] = await db.insert(schema.tasks).values({ userId, title: "Imprimir", activityId: a.id! }).returning();
    const d = ok(await deleteActivity(userId, a.id!));
    let [task] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, t.id));
    expect(task.activityId).toBeNull();
    expect((await undoChange(userId, d.changeId!)).ok).toBe(true);
    [task] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, t.id));
    expect(task.activityId).toBe(a.id);
  });

  it("los viajes de varios días son de día completo y no ocupan horas", async () => {
    ok(await createActivity(userId, { title: "Viaje", categoryId: cat.viaje, allDay: true, date: "2027-01-09", endDate: "2027-01-10" }));
    expect((await getAllDay(userId, "2027-01-10", "2027-01-10")).map((a) => a.title)).toEqual(["Viaje"]);
    expect((await occ("2027-01-09", "2027-01-10")).length).toBe(0);
    const bad = await createActivity(userId, { title: "Mal", categoryId: cat.viaje, allDay: true, date: "2027-01-09", endDate: "2027-01-08" });
    expect(bad.ok).toBe(false);
  });
});

describe("series recurrentes", () => {
  let seriesId = "";
  it("una serie puede repetirse varios días", async () => {
    const r = ok(await createSeries(userId, { title: "Natación", categoryId: cat.entreno, weekdays: [1, 3], startMin: 1140, durationMin: 60, startsOn: MON, endsOn: "2027-03-31" }));
    seriesId = r.id!;
    const w = (await occ(MON, "2027-01-10")).filter((o) => o.seriesId === seriesId);
    expect(w.map((o) => o.date)).toEqual([TUE, THU]);
  });

  it("cambiar solo un día crea una excepción y no toca el resto", async () => {
    ok(await editOccurrence(userId, { seriesId, originalDate: TUE, scope: "one", changes: { startMin: 1200 } }));
    const w = (await occ(MON, "2027-01-17")).filter((o) => o.seriesId === seriesId);
    expect(w.map((o) => [o.date, o.startMin])).toEqual([[TUE, 1200], [THU, 1140], ["2027-01-12", 1140], ["2027-01-14", 1140]]);
    // Volver a ponerlo como estaba elimina la excepción
    ok(await restoreOccurrence(userId, seriesId, TUE));
    expect((await occ(TUE)).find((o) => o.seriesId === seriesId)!.startMin).toBe(1140);
  });

  it("la categoría de un solo día no se puede cambiar (es de la serie)", async () => {
    const r = await editOccurrence(userId, { seriesId, originalDate: TUE, scope: "one", changes: { categoryId: cat.personal } });
    expect(r.ok).toBe(false);
  });

  it("«este y los siguientes» parte la serie: lo anterior no cambia", async () => {
    // Una excepción futura (cancelación) debe seguir existiendo tras partir la serie
    ok(await cancelOccurrence(userId, seriesId, "2027-01-21", "Excursión"));
    const r = ok(await editOccurrence(userId, { seriesId, originalDate: "2027-01-12", scope: "future", changes: { startMin: 1170 } }));
    expect(r.id).not.toBe(seriesId);
    const all = (await occ(MON, "2027-01-24")).filter((o) => o.title === "Natación");
    expect(all.map((o) => [o.date, o.startMin, o.cancelled])).toEqual([
      [TUE, 1140, false], [THU, 1140, false], ["2027-01-12", 1170, false], ["2027-01-14", 1170, false],
      ["2027-01-19", 1170, false], ["2027-01-21", 1170, true],
    ]);
    // Deshacer vuelve a dejar una sola serie con la cancelación en su sitio
    expect((await undoChange(userId, r.changeId!)).ok).toBe(true);
    const back = (await occ(MON, "2027-01-24")).filter((o) => o.title === "Natación");
    expect(back.every((o) => o.seriesId === seriesId)).toBe(true);
    expect(back.map((o) => [o.date, o.startMin, o.cancelled])).toEqual([
      [TUE, 1140, false], [THU, 1140, false], ["2027-01-12", 1140, false], ["2027-01-14", 1140, false],
      ["2027-01-19", 1140, false], ["2027-01-21", 1140, true],
    ]);
  });

  it("mover «este y los siguientes» a otro día cambia el día de la semana desde ahí", async () => {
    const r = ok(await editOccurrence(userId, { seriesId, originalDate: "2027-01-19", scope: "future", changes: { date: "2027-01-20" } }));
    const w = (await occ("2027-01-11", "2027-01-31")).filter((o) => o.title === "Natación" && !o.cancelled);
    expect(w.map((o) => o.date)).toEqual(["2027-01-12", "2027-01-14", "2027-01-20", "2027-01-21", "2027-01-27", "2027-01-28"].filter((d) => d !== "2027-01-21"));
    expect((await undoChange(userId, r.changeId!)).ok).toBe(true);
  });

  it("en el primer día de la serie, «este y los siguientes» cambia la serie entera", async () => {
    const s = ok(await createSeries(userId, { title: "Piano", categoryId: cat.personal, weekdays: [0], startMin: 1020, durationMin: 45, startsOn: MON }));
    const r = ok(await editOccurrence(userId, { seriesId: s.id!, originalDate: MON, scope: "future", changes: { title: "Piano (clase)" } }));
    expect(r.id).toBe(s.id);
    const rows = await db.select().from(schema.recurringSeries).where(eq(schema.recurringSeries.title, "Piano (clase)"));
    expect(rows).toHaveLength(1);
  });

  it("marcar como hecha un día de la serie y desmarcarlo", async () => {
    ok(await setDone(userId, `${seriesId}@${THU}`, true));
    expect((await occ(THU)).find((o) => o.seriesId === seriesId)!.done).toBe(true);
    ok(await setDone(userId, `${seriesId}@${THU}`, false));
    expect((await occ(THU)).find((o) => o.seriesId === seriesId)!.done).toBe(false);
  });

  it("eliminar desde una fecha conserva lo anterior", async () => {
    ok(await deleteSeries(userId, seriesId, "2027-02-01"));
    const [s] = await db.select().from(schema.recurringSeries).where(eq(schema.recurringSeries.id, seriesId));
    expect(s.endsOn).toBe("2027-01-31");
    expect((await occ(TUE)).some((o) => o.seriesId === seriesId)).toBe(true);
  });
});

describe("festivos", () => {
  it("cancela solo las clases de ese día y el horario sigue igual otras semanas", async () => {
    const mate = ok(await createSeries(userId, { title: "Matemáticas", categoryId: cat.colegio, weekdays: [0, 2], startMin: 510, durationMin: 60, startsOn: "2026-09-14", endsOn: "2027-06-18", locked: true }));
    const gym = ok(await createSeries(userId, { title: "Gimnasio", categoryId: cat.entreno, weekdays: [0], startMin: 1080, durationMin: 60, startsOn: MON }));
    const h = ok(await markHoliday(userId, NEXT_MON, "Fiesta local"));
    expect(h.message).toContain("Canceladas 1 clase");
    const day = await occ(NEXT_MON);
    expect(day.find((o) => o.seriesId === mate.id)).toMatchObject({ cancelled: true, cancelReason: "Festivo: Fiesta local" });
    expect(day.find((o) => o.seriesId === gym.id)!.cancelled).toBe(false);
    expect((await occ("2027-01-18")).find((o) => o.seriesId === mate.id)!.cancelled).toBe(false);
    expect((await getAllDay(userId, NEXT_MON, NEXT_MON)).map((a) => a.title)).toEqual(["Fiesta local"]);
    expect((await markHoliday(userId, NEXT_MON)).ok).toBe(false);
    // Las clases no se marcan como hechas
    expect((await setDone(userId, `${mate.id}@${WED}`, true)).ok).toBe(false);
    // Quitar el festivo recupera las clases
    ok(await deleteActivity(userId, h.id!));
    expect((await occ(NEXT_MON)).find((o) => o.seriesId === mate.id)!.cancelled).toBe(false);
  });
  it("una clase creada después del festivo tampoco hay ese día; deshacer la quita entera", async () => {
    const h = ok(await markHoliday(userId, "2027-02-01", "Puente"));
    const lengua = ok(await createSeries(userId, { title: "Lengua", categoryId: cat.colegio, weekdays: [0], startMin: 600, durationMin: 60, startsOn: "2027-01-25", locked: true }));
    expect(lengua.message).toContain("sin clase en 1 festivo");
    expect((await occ("2027-02-01")).find((o) => o.seriesId === lengua.id)).toMatchObject({ cancelled: true, cancelReason: "Festivo: Puente" });
    expect((await occ("2027-02-08")).find((o) => o.seriesId === lengua.id)!.cancelled).toBe(false);
    // Una actividad que no es clase no se cancela por el festivo
    const otro = ok(await createSeries(userId, { title: "Guitarra", categoryId: cat.personal, weekdays: [0], startMin: 1000, durationMin: 60, startsOn: "2027-01-25" }));
    expect((await occ("2027-02-01")).find((o) => o.seriesId === otro.id)!.cancelled).toBe(false);
    expect((await undoChange(userId, otro.changeId!)).ok).toBe(true);
    expect((await undoChange(userId, lengua.changeId!)).ok).toBe(true);
    expect((await occ("2027-02-01")).some((o) => o.seriesId === lengua.id)).toBe(false);
    ok(await deleteActivity(userId, h.id!));
  });

  it("mover o alargar un festivo mueve las clases canceladas; borrarlo las recupera todas", async () => {
    const fis = ok(await createSeries(userId, { title: "Física", categoryId: cat.colegio, weekdays: [0, 1, 2, 3, 4], startMin: 720, durationMin: 60, startsOn: "2027-02-15", endsOn: "2027-03-31", locked: true }));
    const state = async () => (await occ("2027-02-15", "2027-02-19")).filter((o) => o.seriesId === fis.id).map((o) => o.cancelled);
    const h = ok(await markHoliday(userId, "2027-02-15", "Carnaval"));
    expect(await state()).toEqual([true, false, false, false, false]);
    ok(await updateActivity(userId, h.id!, { date: "2027-02-16", endDate: "2027-02-17" }));
    expect(await state()).toEqual([false, true, true, false, false]);
    const t = ok(await updateActivity(userId, h.id!, { title: "Carnaval (2 días)" }));
    expect(await state()).toEqual([false, true, true, false, false]);
    expect((await undoChange(userId, t.changeId!)).ok).toBe(true);
    const del = ok(await deleteActivity(userId, h.id!));
    expect(del.message).toContain("recuperadas 3 clases"); // 2 de Física y la Matemáticas del miércoles
    expect(await state()).toEqual([false, false, false, false, false]);
    expect((await undoChange(userId, del.changeId!)).ok).toBe(true);
    expect(await state()).toEqual([false, true, true, false, false]);
  });
});

describe("deshacer", () => {
  it("no deshace un cambio si otro posterior tocó lo mismo", async () => {
    const a = ok(await createActivity(userId, { title: "Cine", categoryId: cat.personal, date: "2027-02-05", startMin: 1200 }));
    const m = ok(await updateActivity(userId, a.id!, { startMin: 1230 }));
    const r = await undoChange(userId, a.changeId!);
    expect(r.ok).toBe(false);
    expect((await undoChange(userId, m.changeId!)).ok).toBe(true);
    expect((await undoChange(userId, a.changeId!)).ok).toBe(true);
    const rows = await db.select().from(schema.activities).where(and(eq(schema.activities.userId, userId), eq(schema.activities.title, "Cine")));
    expect(rows).toHaveLength(0);
    expect((await undoChange(userId, a.changeId!)).ok).toBe(false);
  });
});

describe("plan aceptado", () => {
  it("coloca las planificables y avisa de solapes", async () => {
    const p = ok(await createActivity(userId, { title: "Biología · Repaso", categoryId: cat.estudio, kind: "planificable", durationMin: 60 }));
    ok(await createActivity(userId, { title: "Dentista", categoryId: cat.cita, date: "2027-02-10", startMin: 1140, durationMin: 60 }));
    const r = ok(await applyPlan(userId, [{ activityId: p.id!, date: "2027-02-10", startMin: 1110 }]));
    expect(r.conflicts.map((c) => c.title)).toEqual(["Dentista"]);
    const puntual = ok(await createActivity(userId, { title: "Fija", categoryId: cat.cita, date: "2027-02-11", startMin: 600 }));
    expect((await applyPlan(userId, [{ activityId: puntual.id!, date: "2027-02-12", startMin: 600 }])).ok).toBe(false);
  });
});
