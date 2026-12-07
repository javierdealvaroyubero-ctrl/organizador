import {
  pgTable, uuid, text, integer, boolean, date, timestamp, pgEnum, unique, numeric, index, jsonb, customType, type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/**
 * Modelo de datos.
 * - Todas las tablas llevan user_id para poder añadir inicio de sesión sin rehacer nada.
 * - is_demo marca los datos de demostración para poder borrarlos con un botón.
 * - Las series recurrentes guardan la regla; las ocurrencias se calculan (src/lib/occurrences.ts).
 */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Cuenta de inicio de sesión (Supabase Auth). Vacío en local, donde no hay inicio de sesión. */
  authId: uuid("auth_id").unique(),
  name: text("name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const preferences = pgTable("preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  dayStartMin: integer("day_start_min").notNull().default(7 * 60),
  dayEndMin: integer("day_end_min").notNull().default(25 * 60), // 01:00 del día siguiente
  slotMinutes: integer("slot_minutes").notNull().default(30),
  /** Descanso mínimo entre actividades al planificar */
  breakMin: integer("break_min").notNull().default(15),
  /** Máximo de tiempo planificado automáticamente por día */
  maxPlannedMinPerDay: integer("max_planned_min_per_day").notNull().default(240),
  /** Modelo de IA elegido en Configuración */
  aiModel: text("ai_model").notNull().default("claude-opus-5-5"),
});

/** Franjas en las que el usuario está disponible para que el planificador coloque actividades. */
export const availability = pgTable("availability", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  weekday: integer("weekday").notNull(), // 0 = lunes … 6 = domingo
  startMin: integer("start_min").notNull(),
  endMin: integer("end_min").notNull(),
}, (t) => [index().on(t.userId)]);

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [unique().on(t.userId, t.key)]);

export const subjects = pgTable("subjects", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull(),
  teacher: text("teacher"),
  isDemo: boolean("is_demo").notNull().default(false),
});

export const recurringSeries = pgTable("recurring_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  categoryId: uuid("category_id").notNull().references(() => categories.id),
  subjectId: uuid("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  weekdays: integer("weekdays").array().notNull(), // días de repetición (0 = lunes … 6 = domingo)
  startMin: integer("start_min").notNull(),
  durationMin: integer("duration_min").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on"),
  locked: boolean("locked").notNull().default(false), // p. ej. clases: no se arrastran
  notes: text("notes"),
  /** Entrenamiento: deporte y rutina de gimnasio que se hacen en esta actividad */
  sportId: uuid("sport_id").references((): AnyPgColumn => sports.id, { onDelete: "set null" }),
  routineId: uuid("routine_id").references((): AnyPgColumn => routines.id, { onDelete: "set null" }),
  isDemo: boolean("is_demo").notNull().default(false),
}, (t) => [index().on(t.userId)]);

export const exceptionKind = pgEnum("exception_kind", ["cancel", "modify"]);

export const seriesExceptions = pgTable("series_exceptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  seriesId: uuid("series_id").notNull().references(() => recurringSeries.id, { onDelete: "cascade" }),
  originalDate: date("original_date").notNull(),
  kind: exceptionKind("kind").notNull(),
  newDate: date("new_date"),
  newStartMin: integer("new_start_min"),
  newDurationMin: integer("new_duration_min"),
  newTitle: text("new_title"),
  reason: text("reason"),
}, (t) => [unique().on(t.seriesId, t.originalDate)]);

export const seriesCompletions = pgTable("series_completions", {
  seriesId: uuid("series_id").notNull().references(() => recurringSeries.id, { onDelete: "cascade" }),
  originalDate: date("original_date").notNull(),
}, (t) => [unique().on(t.seriesId, t.originalDate)]);

export const activityKind = pgEnum("activity_kind", ["puntual", "planificable"]);
export const priority = pgEnum("priority", ["alta", "media", "baja"]);

export const activities = pgTable("activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  categoryId: uuid("category_id").notNull().references(() => categories.id),
  subjectId: uuid("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  kind: activityKind("kind").notNull().default("puntual"),
  date: date("date"), // null = planificable aún sin colocar
  startMin: integer("start_min"),
  durationMin: integer("duration_min").notNull().default(60),
  /** Día completo (viajes, festivos). Con endDate puede durar varios días. */
  allDay: boolean("all_day").notNull().default(false),
  endDate: date("end_date"),
  priority: priority("priority").notNull().default("media"),
  /** Fecha límite (incluida) para colocar una actividad planificable */
  dueDate: date("due_date"),
  done: boolean("done").notNull().default(false),
  notes: text("notes"),
  /** Objetivo al que contribuye (opcional) */
  goalId: uuid("goal_id").references((): AnyPgColumn => goals.id, { onDelete: "set null" }),
  /** Entrenamiento: deporte y rutina de gimnasio que se hacen en esta actividad */
  sportId: uuid("sport_id").references((): AnyPgColumn => sports.id, { onDelete: "set null" }),
  routineId: uuid("routine_id").references((): AnyPgColumn => routines.id, { onDelete: "set null" }),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.date)]);

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  priority: priority("priority").notNull().default("media"),
  dueDate: date("due_date"),
  done: boolean("done").notNull().default(false),
  /** Cuándo se completó (para las estadísticas) */
  doneAt: timestamp("done_at", { withTimezone: true }),
  activityId: uuid("activity_id").references(() => activities.id, { onDelete: "set null" }),
  /** Objetivo del que es una acción concreta (opcional) */
  goalId: uuid("goal_id").references((): AnyPgColumn => goals.id, { onDelete: "set null" }),
  /** Asignatura (deberes, trabajos…) */
  subjectId: uuid("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  notes: text("notes"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const goalLevel = pgEnum("goal_level", ["diario", "semanal", "mensual", "anual"]);
/**
 * Cómo se mide un objetivo cuantificable:
 * - manual: lo apuntas tú (p. ej. páginas leídas)
 * - horas: horas de actividades COMPLETADAS de una categoría (y asignatura) en su periodo
 * - sesiones: número de actividades completadas de una categoría en su periodo (p. ej. entrenamientos)
 * - tareas: tareas completadas que son acciones de este objetivo
 */
export const goalMetric = pgEnum("goal_metric", ["manual", "horas", "sesiones", "tareas"]);

export const goals = pgTable("goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  level: goalLevel("level").notNull(),
  title: text("title").notNull(),
  /** Objetivo superior del que forma parte (p. ej. el semanal de un diario) */
  parentId: uuid("parent_id").references((): AnyPgColumn => goals.id, { onDelete: "set null" }),
  measurable: boolean("measurable").notNull().default(false),
  target: numeric("target"),
  unit: text("unit"),
  metric: goalMetric("metric").notNull().default("manual"),
  /** Valor apuntado a mano (solo con metric = manual) */
  current: numeric("current").notNull().default("0"),
  categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
  subjectId: uuid("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  /** Inicio del periodo: el día, el lunes de la semana, el día 1 del mes o el 1 de enero */
  periodStart: date("period_start").notNull(),
  deadline: date("deadline"),
  priority: priority("priority").notNull().default("media"),
  notes: text("notes"),
  done: boolean("done").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.level, t.periodStart)]);

/** Revisión semanal: qué ha ido bien y qué cambiar (una por semana). */
export const goalReviews = pgTable("goal_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  weekStart: date("week_start").notNull(),
  notes: text("notes").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique().on(t.userId, t.weekStart)]);

// ---------- Estudios (Fase 4) ----------

/** Temas y unidades de una asignatura. */
export const topics = pgTable("topics", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subjectId: uuid("subject_id").notNull().references(() => subjects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  notes: text("notes"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.subjectId)]);

/** Temario de un examen. El examen es una actividad del calendario (categoría «Examen»). */
export const examTopics = pgTable("exam_topics", {
  activityId: uuid("activity_id").notNull().references(() => activities.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
}, (t) => [unique().on(t.activityId, t.topicId)]);

/** Material de estudio subido (PDF, Word, texto, fotos de apuntes o ejercicios). El texto extraído alimenta la IA. */
export const materials = pgTable("materials", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subjectId: uuid("subject_id").notNull().references(() => subjects.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").references(() => topics.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  /** pdf | documento | texto | imagen */
  kind: text("kind").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull().default(0),
  /** Dónde está el archivo original (almacenamiento de Supabase o disco local) */
  storagePath: text("storage_path"),
  /** listo | pendiente (falta la IA para leerlo) | sin_texto | error */
  textStatus: text("text_status").notNull().default("pendiente"),
  textChars: integer("text_chars").notNull().default(0),
  pages: integer("pages"),
  error: text("error"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.subjectId)]);

/** Fragmentos del texto de cada material, con índice de búsqueda en español (para citar de dónde sale cada respuesta). */
export const materialChunks = pgTable("material_chunks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  materialId: uuid("material_id").notNull().references(() => materials.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  content: text("content").notNull(),
  tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('spanish', coalesce(content, ''))`),
}, (t) => [index().on(t.materialId, t.idx), index("material_chunks_tsv_idx").using("gin", t.tsv)]);

/** Resultados de las herramientas de IA (resúmenes, tests, ejercicios, exámenes…) y sus correcciones: el historial de estudio. */
export const studyItems = pgTable("study_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subjectId: uuid("subject_id").notNull().references(() => subjects.id, { onDelete: "cascade" }),
  topicIds: uuid("topic_ids").array().notNull().default(sql`'{}'::uuid[]`),
  /** resumen | test | ejercicios | explicacion | examen | correccion */
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  params: jsonb("params").notNull().default({}),
  content: jsonb("content").notNull(),
  /** Respuestas y corrección (tests y exámenes) */
  result: jsonb("result"),
  /** Nota sobre 10 */
  score: numeric("score"),
  sources: jsonb("sources").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [index().on(t.userId, t.subjectId, t.createdAt)]);

/** Conversaciones con la IA: chat de estudio (por asignatura) y asistente general. */
export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** estudio | asistente */
  scope: text("scope").notNull(),
  subjectId: uuid("subject_id").references(() => subjects.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("Conversación"),
  /** Mensajes completos tal como los devuelve la IA (solo se añaden, nunca se reescriben) */
  messages: jsonb("messages").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.scope, t.updatedAt)]);

// ---------- Entrenamientos (Fase 5) ----------

/** Métrica propia de un deporte (p. ej. distancia en km al correr). */
export type SportMetric = { key: string; label: string; unit: string };

/**
 * Deportes que practica la persona, con su perfil (lo usa la IA para planificar).
 * kind: gimnasio (rutinas con ejercicios, series, repeticiones y pesos) u otro (métricas propias).
 */
export const sports = pgTable("sports", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("otro"),
  /** principiante | intermedio | avanzado | competicion */
  level: text("level").notNull().default("principiante"),
  goal: text("goal"),
  daysPerWeek: integer("days_per_week"),
  minutesPerSession: integer("minutes_per_session"),
  experience: text("experience"),
  preferences: text("preferences"),
  limitations: text("limitations"),
  metrics: jsonb("metrics").$type<SportMetric[]>().notNull().default([]),
  color: text("color").notNull().default("#10B981"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId)]);

/** Ejercicios de gimnasio de la persona, con su grupo muscular y su marca objetivo (opcional). */
export const exercises = pgTable("exercises", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  muscleGroup: text("muscle_group").notNull(),
  equipment: text("equipment"),
  notes: text("notes"),
  targetKg: numeric("target_kg"),
  targetReps: integer("target_reps"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique().on(t.userId, t.name)]);

/** Rutinas de gimnasio (p. ej. «Torso A»). Su horario en el calendario son series con routineId. */
export const routines = pgTable("routines", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sportId: uuid("sport_id").notNull().references(() => sports.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId)]);

export const routineExercises = pgTable("routine_exercises", {
  id: uuid("id").primaryKey().defaultRandom(),
  routineId: uuid("routine_id").notNull().references(() => routines.id, { onDelete: "cascade" }),
  exerciseId: uuid("exercise_id").notNull().references(() => exercises.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  sets: integer("sets").notNull().default(3),
  repsMin: integer("reps_min").notNull().default(8),
  repsMax: integer("reps_max").notNull().default(12),
  weightKg: numeric("weight_kg"),
  restSec: integer("rest_sec").notNull().default(90),
  notes: text("notes"),
}, (t) => [index().on(t.routineId)]);

/**
 * Sesiones de entrenamiento registradas (de cualquier deporte).
 * occurrenceKey: la actividad del calendario de la que viene (se marca como hecha), si la hay.
 */
export const workoutSessions = pgTable("workout_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sportId: uuid("sport_id").notNull().references(() => sports.id, { onDelete: "cascade" }),
  routineId: uuid("routine_id").references(() => routines.id, { onDelete: "set null" }),
  date: date("date").notNull(),
  startMin: integer("start_min"),
  durationMin: integer("duration_min").notNull(),
  occurrenceKey: text("occurrence_key"),
  /** Esfuerzo percibido del 1 al 10 */
  effort: integer("effort"),
  notes: text("notes"),
  /** Valores de las métricas del deporte: { distancia: 5.2, tiempo: 28 } */
  metrics: jsonb("metrics").$type<Record<string, number>>().notNull().default({}),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.date)]);

/** Series hechas en una sesión de gimnasio. */
export const sessionSets = pgTable("session_sets", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id").notNull().references(() => workoutSessions.id, { onDelete: "cascade" }),
  exerciseId: uuid("exercise_id").notNull().references(() => exercises.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  reps: integer("reps").notNull(),
  weightKg: numeric("weight_kg"),
  restSec: integer("rest_sec"),
}, (t) => [index().on(t.sessionId), index().on(t.exerciseId)]);

/** Planes y rutinas propuestos por la IA (se guardan para revisarlos antes de aplicarlos). */
export const trainingPlans = pgTable("training_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** plan (semana con todos los deportes) | rutina (rutinas de gimnasio) */
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  params: jsonb("params").notNull().default({}),
  content: jsonb("content").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.userId, t.createdAt)]);

/**
 * Acciones importantes que propone el asistente (borrar, festivos, reorganizar…): no se hacen hasta que
 * la persona pulsa «Confirmar». Se vuelven a validar al confirmarlas.
 */
export const assistantActions = pgTable("assistant_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "cascade" }),
  tool: text("tool").notNull(),
  input: jsonb("input").notNull(),
  /** Resumen claro de lo que se va a hacer (lo escribe la aplicación, no la IA) */
  summary: text("summary").notNull(),
  /** pendiente | en_curso | hecha | cancelada | fallida */
  status: text("status").notNull().default("pendiente"),
  result: text("result"),
  changeId: uuid("change_id"),
  /** Si ya se le ha contado a la IA cómo terminó (para el siguiente mensaje) */
  reported: boolean("reported").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [index().on(t.userId, t.conversationId)]);

/**
 * Registro de cambios: guarda cómo estaban las filas antes de cada cambio para poder deshacerlo.
 * Lo usan la interfaz y, en la Fase 6, el asistente de IA.
 */
export const changeLog = pgTable("change_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  summary: text("summary").notNull(),
  source: text("source").notNull().default("usuario"),
  entries: jsonb("entries").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
}, (t) => [index().on(t.userId, t.createdAt)]);
