import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Copia de seguridad con todos los datos de la persona (JSON legible). Los archivos subidos no van dentro:
 * su texto extraído sí (en «materiales»). No incluye nada de otras cuentas.
 */
export async function exportUserData(userId: string) {
  const s = schema;
  const by = <T extends { userId: unknown }>(t: T) => eq(t.userId as never, userId);
  const [
    preferencias, disponibilidad, categorias, asignaturas, series, actividades, tareas, objetivos, revisiones, temas, materiales,
    estudio, conversaciones, deportes, ejercicios, rutinas, sesiones, planes, cambios,
  ] = await Promise.all([
    db.select().from(s.preferences).where(by(s.preferences)), db.select().from(s.availability).where(by(s.availability)),
    db.select().from(s.categories).where(by(s.categories)), db.select().from(s.subjects).where(by(s.subjects)),
    db.select().from(s.recurringSeries).where(by(s.recurringSeries)), db.select().from(s.activities).where(by(s.activities)),
    db.select().from(s.tasks).where(by(s.tasks)), db.select().from(s.goals).where(by(s.goals)), db.select().from(s.goalReviews).where(by(s.goalReviews)),
    db.select().from(s.topics).where(by(s.topics)),
    db.select({ id: s.materials.id, subjectId: s.materials.subjectId, topicId: s.materials.topicId, title: s.materials.title, kind: s.materials.kind, mimeType: s.materials.mimeType, textStatus: s.materials.textStatus, createdAt: s.materials.createdAt }).from(s.materials).where(by(s.materials)),
    db.select().from(s.studyItems).where(by(s.studyItems)), db.select().from(s.conversations).where(by(s.conversations)),
    db.select().from(s.sports).where(by(s.sports)), db.select().from(s.exercises).where(by(s.exercises)), db.select().from(s.routines).where(by(s.routines)),
    db.select().from(s.workoutSessions).where(by(s.workoutSessions)), db.select().from(s.trainingPlans).where(by(s.trainingPlans)),
    db.select().from(s.changeLog).where(by(s.changeLog)),
  ]);
  const ids = <T extends { id: string }>(rows: T[]) => rows.map((r) => r.id);
  const [excepciones, completadas, temarioExamenes, ejerciciosDeRutina, series_, textos] = await Promise.all([
    series.length ? db.select().from(s.seriesExceptions).where(inArray(s.seriesExceptions.seriesId, ids(series))) : [],
    series.length ? db.select().from(s.seriesCompletions).where(inArray(s.seriesCompletions.seriesId, ids(series))) : [],
    actividades.length ? db.select().from(s.examTopics).where(inArray(s.examTopics.activityId, ids(actividades))) : [],
    rutinas.length ? db.select().from(s.routineExercises).where(inArray(s.routineExercises.routineId, ids(rutinas))) : [],
    sesiones.length ? db.select().from(s.sessionSets).where(inArray(s.sessionSets.sessionId, ids(sesiones))) : [],
    db.select({ materialId: s.materialChunks.materialId, idx: s.materialChunks.idx, content: s.materialChunks.content }).from(s.materialChunks).where(by(s.materialChunks)),
  ]);
  const textoDe = (id: string) => textos.filter((t) => t.materialId === id).sort((a, b) => a.idx - b.idx).map((t) => t.content).join("\n\n");
  return {
    app: "Organizador", version: 1, exportadoEl: new Date().toISOString(),
    preferencias, disponibilidad, categorias, asignaturas,
    calendario: { series, excepciones, completadas, actividades, temarioExamenes },
    tareas, objetivos: { objetivos, revisiones },
    estudios: { temas, materiales: materiales.map((m) => ({ ...m, texto: textoDe(m.id) })), herramientas: estudio },
    entrenamientos: { deportes, ejercicios, rutinas, ejerciciosDeRutina, sesiones, series: series_, planes },
    conversaciones, historialDeCambios: cambios,
  };
}
