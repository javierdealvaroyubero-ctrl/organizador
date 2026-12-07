import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "./index";
import { addDays, startOfWeek } from "@/lib/dates";
import { canContain } from "@/lib/goals";
import { chunkText } from "@/server/study/extract";
import { EXERCISE_LIBRARY } from "@/lib/training";
import { cancelClassesOn, holidayMap } from "@/server/holidays";

const { categories, subjects, recurringSeries, seriesExceptions, seriesCompletions, activities, tasks, goals, topics, examTopics, materials, materialChunks, sports, exercises, routines, routineExercises, workoutSessions, sessionSets } = schema;

const DEMO_NOTES = `La Reconquista

La Reconquista es el proceso histórico por el que los reinos cristianos de la península ibérica ocuparon los territorios de al-Ándalus. Se suele considerar que comienza con la batalla de Covadonga (722), cuando don Pelayo venció a un destacamento musulmán en Asturias, y termina con la toma de Granada por los Reyes Católicos en 1492.

Etapas principales
1. Siglos VIII-X: formación de los primeros núcleos cristianos (reino de Asturias, condados pirenaicos). La frontera se sitúa en el valle del Duero.
2. Siglo XI: la desintegración del califato de Córdoba (1031) da lugar a los reinos de taifas, que pagan parias a los cristianos. Alfonso VI conquista Toledo en 1085.
3. Siglos XII-XIII: almorávides y almohades frenan el avance cristiano, hasta la batalla de las Navas de Tolosa (1212), que abre el valle del Guadalquivir. Fernando III conquista Córdoba (1236) y Sevilla (1248); Jaime I, Mallorca y Valencia.
4. Siglos XIV-XV: solo queda el reino nazarí de Granada, que se rinde el 2 de enero de 1492.

Repoblación
Los territorios conquistados se repoblaron con distintos sistemas: presura (Duero), concejos con fueros (entre el Duero y el Tajo), órdenes militares (La Mancha y Extremadura) y repartimientos (Andalucía, Murcia y Valencia).`;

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
    // Entrenamientos: deportes con perfil, rutinas de gimnasio y su horario en el calendario.
    await tx.insert(exercises).values(EXERCISE_LIBRARY.map((e) => ({ ...e, userId }))).onConflictDoNothing();
    const exRows = await tx.select().from(exercises).where(eq(exercises.userId, userId));
    const exId = (n: string) => exRows.find((e) => e.name === n)!.id;
    const [gym, futbol, correr] = await tx.insert(sports).values([
      { name: "Gimnasio", kind: "gimnasio", level: "intermedio", daysPerWeek: 3, minutesPerSession: 80, goal: "Ganar fuerza y rendir más en el fútbol", experience: "Un año entrenando con rutina", preferences: "Por la tarde, después de estudiar", color: "#10B981" },
      { name: "Fútbol", kind: "otro", level: "intermedio", daysPerWeek: 3, minutesPerSession: 90, goal: "Ser titular esta temporada", experience: "Cinco años en el club del barrio", limitations: "Molestias leves en el tobillo izquierdo", color: "#0EA5E9",
        metrics: [{ key: "minutos_jugados", label: "Minutos jugados", unit: "min" }, { key: "goles", label: "Goles/puntos", unit: "" }, { key: "asistencias", label: "Asistencias", unit: "" }] },
      { name: "Correr", kind: "otro", level: "principiante", daysPerWeek: 1, minutesPerSession: 35, goal: "Correr 10 km antes del verano", color: "#F97316",
        metrics: [{ key: "distancia", label: "Distancia", unit: "km" }, { key: "fc_media", label: "Pulso medio", unit: "ppm" }, { key: "desnivel", label: "Desnivel", unit: "m" }] },
    ].map((x) => ({ ...x, userId, isDemo: true }))).returning();
    type Def = [string, number, number, number, number | null, number];
    const routineDefs: { name: string; notes: string; items: Def[] }[] = [
      { name: "Torso A", notes: "Empuje y tirón con barra", items: [["Press banca", 4, 6, 8, 50, 120], ["Remo con barra", 4, 8, 10, 45, 90], ["Press militar", 3, 8, 10, 30, 90], ["Jalón al pecho", 3, 10, 12, 40, 75], ["Curl con mancuernas", 3, 10, 12, 10, 60]] },
      { name: "Pierna", notes: "Calienta bien el tobillo antes de empezar", items: [["Sentadilla", 4, 6, 8, 60, 150], ["Peso muerto rumano", 3, 8, 10, 50, 120], ["Zancadas", 3, 10, 12, 12, 90], ["Elevación de gemelos", 3, 12, 15, 40, 60], ["Encogimientos abdominales", 3, 15, 20, null, 45]] },
      { name: "Torso B", notes: "Más repeticiones y mancuernas", items: [["Press inclinado con mancuernas", 4, 8, 10, 18, 90], ["Dominadas", 4, 5, 8, null, 120], ["Elevaciones laterales", 3, 12, 15, 6, 60], ["Remo con mancuerna", 3, 10, 12, 20, 75], ["Extensión de tríceps en polea", 3, 10, 12, 20, 60]] },
    ];
    const rts = await tx.insert(routines).values(routineDefs.map((r, i) => ({ userId, sportId: gym.id, name: r.name, notes: r.notes, sortOrder: i, isDemo: true }))).returning();
    await tx.insert(routineExercises).values(routineDefs.flatMap((r, i) => r.items.map(([n, sets, repsMin, repsMax, kg, rest], j) => ({
      routineId: rts[i].id, exerciseId: exId(n), sortOrder: j, sets, repsMin, repsMax, weightKg: kg == null ? null : String(kg), restSec: rest,
    }))));
    const other = [
      { title: "Gimnasio · Torso A", weekdays: [0], startMin: 1080, durationMin: 90, sportId: gym.id, routineId: rts[0].id },
      { title: "Entreno de fútbol", weekdays: [1, 3], startMin: 1170, durationMin: 90, sportId: futbol.id, routineId: null },
      { title: "Gimnasio · Pierna", weekdays: [2], startMin: 1080, durationMin: 90, sportId: gym.id, routineId: rts[1].id },
      { title: "Gimnasio · Torso B", weekdays: [4], startMin: 1080, durationMin: 75, sportId: gym.id, routineId: rts[2].id },
    ].map((r) => ({ ...r, userId, categoryId: cat("entreno"), subjectId: null, locked: false, isDemo: true, startsOn: "2026-09-14", endsOn: null }));
    const series = await tx.insert(recurringSeries).values([...classRows, ...other]).returning();

    // Historial de las 6 semanas anteriores (la semana actual se deja libre para registrarla tú).
    const trainSeries = series.filter((x) => x.sportId);
    for (let w = 6; w >= 1; w--) {
      const n = 6 - w; // 0 = la más antigua: los pesos suben poco a poco
      for (const sr of trainSeries) {
        for (const wd of sr.weekdays) {
          const date = addDays(mon, wd - 7 * w);
          if (date < sr.startsOn) continue;
          await tx.insert(seriesCompletions).values({ seriesId: sr.id, originalDate: date }).onConflictDoNothing();
          const isGym = sr.sportId === gym.id;
          const [ses] = await tx.insert(workoutSessions).values({
            userId, sportId: sr.sportId!, routineId: sr.routineId, date, startMin: sr.startMin, durationMin: sr.durationMin - (n % 2) * 5,
            effort: 6 + (n % 3), occurrenceKey: `${sr.id}@${date}`, isDemo: true,
            metrics: isGym ? {} : { goles: (n + wd) % 3 === 0 ? 1 : 0, asistencias: (n + wd) % 4 === 1 ? 1 : 0 },
            notes: n === 2 && isGym ? "Buenas sensaciones, subo peso la próxima." : null,
          }).returning();
          if (!isGym) continue;
          const def = routineDefs[rts.findIndex((r) => r.id === sr.routineId)];
          const rows = def.items.flatMap(([name, sets, repsMin, repsMax, kg, rest]) => Array.from({ length: sets }, (_, k) => {
            const step = kg == null ? 0 : kg >= 30 ? 2.5 : 1;
            const weight = kg == null ? null : kg + step * Math.floor(n * (kg >= 30 ? 1 : 0.5));
            const reps = kg == null ? repsMin + Math.min(n, repsMax - repsMin) - (k === sets - 1 ? 1 : 0) : k === sets - 1 ? repsMin : repsMax - (n % 2);
            return { name, reps: Math.max(1, reps), weight, rest };
          }));
          await tx.insert(sessionSets).values(rows.map((r, i) => ({ sessionId: ses.id, exerciseId: exId(r.name), idx: i, reps: r.reps, weightKg: r.weight == null ? null : String(r.weight), restSec: r.rest })));
        }
      }
      // Carrera suelta los domingos (sin actividad en el calendario).
      const sunday = addDays(mon, 6 - 7 * w);
      const km = 4 + n * 0.5;
      await tx.insert(workoutSessions).values({ userId, sportId: correr.id, date: sunday, startMin: 600, durationMin: Math.round(km * 6.1), effort: 6, metrics: { distancia: km, fc_media: 162 - n }, isDemo: true });
    }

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

    // Temas, temario del examen y apuntes de ejemplo (para probar las herramientas de estudio con IA).
    const tps = await tx.insert(topics).values([
      ["Historia", "Tema 4: Al-Ándalus"], ["Historia", "Tema 5: Los reinos cristianos"], ["Historia", "Tema 6: La Reconquista"],
      ["Matemáticas", "Trigonometría"], ["Matemáticas", "Derivadas"],
    ].map(([subj, name], i) => ({ userId, subjectId: sid(subj), name, sortOrder: i, isDemo: true }))).returning();
    await tx.insert(examTopics).values(tps.filter((t) => t.subjectId === sid("Historia")).map((t) => ({ activityId: acts[4].id, topicId: t.id })));
    const notes = DEMO_NOTES;
    const [mat] = await tx.insert(materials).values({
      userId, subjectId: sid("Historia"), topicId: tps[2].id, title: "Apuntes: la Reconquista", kind: "texto", mimeType: "text/plain",
      sizeBytes: notes.length, textStatus: "listo", textChars: notes.length, isDemo: true,
    }).returning();
    await tx.insert(materialChunks).values(chunkText(notes).map((content, idx) => ({ userId, materialId: mat.id, idx, content })));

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

    // Objetivos conectados: anual → mensual → semanal, con progreso calculado con datos reales.
    const month = today.slice(0, 7) + "-01";
    const goal = async (v: Omit<typeof goals.$inferInsert, "userId">) => (await tx.insert(goals).values({ ...v, userId, isDemo: true }).returning())[0];
    const year = await goal({ level: "anual", title: "Aprobar todas las asignaturas", periodStart: today.slice(0, 4) + "-01-01", priority: "alta" });
    const hist = await goal({ level: "mensual", title: "Sacar más de un 7 en Historia", periodStart: month, parentId: year.id, priority: "alta" });
    const prep = await goal({ level: "semanal", title: "Preparar el examen de Historia", periodStart: mon, parentId: canContain(hist, "semanal", mon) ? hist.id : null, measurable: true, metric: "tareas", target: "3", priority: "alta" });
    await goal({ level: "semanal", title: "Estudiar 10 horas", periodStart: mon, measurable: true, metric: "horas", target: "10", categoryId: cat("estudio") });
    await goal({ level: "semanal", title: "Completar 5 entrenamientos", periodStart: mon, measurable: true, metric: "sesiones", target: "5", categoryId: cat("entreno") });
    await goal({ level: "diario", title: "Repasar 1 hora de Matemáticas", periodStart: today, measurable: true, metric: "horas", target: "1", categoryId: cat("estudio"), subjectId: sid("Matemáticas") });
    await tx.insert(tasks).values([
      { title: "Hacer esquemas de los temas 4 y 5", done: true, doneAt: new Date(), dueDate: today },
      { title: "Repasar las fechas clave", dueDate: addDays(today, 1) },
      { title: "Hacer un examen de prueba", dueDate: addDays(today, 2) },
    ].map((t) => ({ ...t, userId, goalId: prep.id, priority: "media" as const, isDemo: true })));
    await tx.update(activities).set({ sportId: futbol.id }).where(and(eq(activities.userId, userId), eq(activities.isDemo, true), eq(activities.title, "Partido de fútbol")));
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
    await tx.delete(sports).where(and(eq(sports.userId, userId), eq(sports.isDemo, true)));
    await tx.delete(subjects).where(and(eq(subjects.userId, userId), eq(subjects.isDemo, true)));
  });
}
