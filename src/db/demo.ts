import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "./index";
import { addDays, startOfWeek } from "@/lib/dates";
import { cancelClassesOn, holidayMap } from "@/server/holidays";

const { categories, subjects, recurringSeries, seriesExceptions, activities, tasks, goals } = schema;

/**
 * Datos de demostración. Todo lleva is_demo = true y se borra con removeDemoData(),
 * sin tocar nada de lo que haya creado el usuario.
 */
export async function loadDemoData(userId: string, today: string) {
  await removeDemoData(userId);
  const cats = await db.select().from(categories).where(eq(categories.userId, userId));
  const cat = (k: string) => cats.find((c) => c.key === k)!.id;
  const mon = startOfWeek(today);
  const schoolYear = { startsOn: "2026-09-14", endsOn: "2027-06-18" };

  await db.transaction(async (tx) => {
    const subjDefs = [
      ["Matemáticas", "#2563EB"], ["Lengua", "#EA580C"], ["Inglés", "#0D9488"], ["Historia", "#A16207"],
      ["Física y Química", "#7C3AED"], ["Biología", "#16A34A"], ["Educación Física", "#BE123C"], ["Filosofía", "#4F46E5"],
    ] as const;
    const subj = await tx.insert(subjects).values(subjDefs.map(([name, color]) => ({ userId, name, color, isDemo: true }))).returning();
    const sid = (n: string) => subj.find((s) => s.name === n)!.id;
    const timetable = [
      ["Matemáticas", "Lengua", "Inglés", "Historia", "Física y Química"],
      ["Física y Química", "Matemáticas", "Biología", "Lengua", "Educación Física"],
      ["Inglés", "Historia", "Matemáticas", "Filosofía", "Biología"],
      ["Lengua", "Matemáticas", "Física y Química", "Inglés", "Historia"],
      ["Biología", "Historia", "Lengua", "Matemáticas", "Filosofía"],
    ];
    const slots = [510, 570, 630, 720, 780];
    const classRows = timetable.flatMap((day, wd) => day.map((name, i) => ({
      userId, title: name, categoryId: cat("colegio"), subjectId: sid(name), weekdays: [wd], startMin: slots[i],
      durationMin: 60, locked: true, isDemo: true, ...schoolYear,
    })));
    const other = [
      { title: "Gimnasio · Torso A", weekdays: [0], startMin: 1080, durationMin: 90 },
      { title: "Entreno de fútbol", weekdays: [1, 3], startMin: 1170, durationMin: 90 },
      { title: "Gimnasio · Pierna", weekdays: [2], startMin: 1080, durationMin: 90 },
      { title: "Gimnasio · Torso B", weekdays: [4], startMin: 1080, durationMin: 75 },
    ].map((r) => ({ ...r, userId, categoryId: cat("entreno"), subjectId: null, locked: false, isDemo: true, startsOn: "2026-09-14", endsOn: null }));
    const series = await tx.insert(recurringSeries).values([...classRows, ...other]).returning();

    const d = (i: number) => addDays(mon, i);
    const acts = await tx.insert(activities).values([
      { title: "Matemáticas · Trigonometría", cat: "estudio", subj: "Matemáticas", kind: "planificable", date: d(0), startMin: 990, durationMin: 90 },
      { title: "Historia · Repaso temas 4–6", cat: "estudio", subj: "Historia", kind: "planificable", date: d(1), startMin: 1020, durationMin: 90 },
      { title: "Trabajo de Biología", cat: "tarea", subj: "Biología", kind: "planificable", date: d(3), startMin: 990, durationMin: 60 },
      { title: "Dentista", cat: "cita", subj: null, kind: "puntual", date: d(3), startMin: 1140, durationMin: 60 },
      { title: "Examen de Historia", cat: "examen", subj: "Historia", kind: "puntual", date: d(4), startMin: 570, durationMin: 60 },
      { title: "Partido de fútbol", cat: "entreno", subj: null, kind: "puntual", date: d(5), startMin: 660, durationMin: 90 },
      { title: "Matemáticas · Ejercicios", cat: "estudio", subj: "Matemáticas", kind: "planificable", date: d(6), startMin: 630, durationMin: 90 },
    ].map((a) => ({
      userId, title: a.title, categoryId: cat(a.cat), subjectId: a.subj ? sid(a.subj) : null,
      kind: a.kind as "puntual" | "planificable", date: a.date, startMin: a.startMin, durationMin: a.durationMin, isDemo: true,
    }))).returning();

    // El examen sustituye a la clase de Historia del viernes: excepción solo para ese día.
    const histFri = series.find((s) => s.weekdays.includes(4) && s.title === "Historia")!;
    await tx.insert(seriesExceptions).values({ seriesId: histFri.id, originalDate: d(4), kind: "cancel", reason: "Hay examen de Historia a esa hora." });

    // Viaje de varios días (día completo) el fin de semana siguiente: el planificador no usa esos días.
    // Y tareas de estudio aún sin colocar («Por planificar»), con fecha límite y prioridad.
    const t = (i: number) => addDays(today, i);
    await tx.insert(activities).values([
      { title: "Viaje a Valencia", categoryId: cat("viaje"), kind: "puntual" as const, date: d(12), endDate: d(13), allDay: true },
      { title: "Historia · Esquemas del tema 6", categoryId: cat("estudio"), subjectId: sid("Historia"), kind: "planificable" as const, durationMin: 60, priority: "alta" as const, dueDate: t(4) },
      { title: "Física · Problemas de cinemática", categoryId: cat("estudio"), subjectId: sid("Física y Química"), kind: "planificable" as const, durationMin: 90, priority: "media" as const, dueDate: t(6) },
      { title: "Lengua · Comentario de texto", categoryId: cat("tarea"), subjectId: sid("Lengua"), kind: "planificable" as const, durationMin: 60, priority: "media" as const, dueDate: t(5) },
      { title: "Inglés · Redacción", categoryId: cat("tarea"), subjectId: sid("Inglés"), kind: "planificable" as const, durationMin: 45, priority: "baja" as const, dueDate: null },
    ].map((a) => ({ ...a, userId, isDemo: true })));

    await tx.insert(tasks).values([
      { title: "Repasar fórmulas de trigonometría", priority: "alta" as const },
      { title: "Imprimir el trabajo de Biología", priority: "media" as const, activityId: acts[2].id },
      { title: "Responder al correo del profesor de Historia", priority: "baja" as const },
    ].map((t) => ({ ...t, userId, dueDate: today, isDemo: true })));

    await tx.insert(goals).values([
      { level: "semanal" as const, title: "Estudiar 10 horas", measurable: true, target: "10", unit: "h" },
      { level: "semanal" as const, title: "Completar 5 entrenamientos", measurable: true, target: "5", unit: "sesiones" },
    ].map((g) => ({ ...g, userId, periodStart: mon, isDemo: true })));
    // Los festivos que ya tenías también cancelan las clases de la demo.
    await cancelClassesOn(tx, userId, await holidayMap(tx, userId), { seriesIds: series.filter((s) => s.categoryId === cat("colegio")).map((s) => s.id) });
  });
}

export async function removeDemoData(userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(tasks).where(and(eq(tasks.userId, userId), eq(tasks.isDemo, true)));
    await tx.delete(goals).where(and(eq(goals.userId, userId), eq(goals.isDemo, true)));
    await tx.delete(activities).where(and(eq(activities.userId, userId), eq(activities.isDemo, true)));
    await tx.delete(recurringSeries).where(and(eq(recurringSeries.userId, userId), eq(recurringSeries.isDemo, true)));
    await tx.delete(subjects).where(and(eq(subjects.userId, userId), eq(subjects.isDemo, true)));
  });
}
