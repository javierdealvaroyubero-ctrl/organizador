import {
  pgTable, uuid, text, integer, boolean, date, timestamp, pgEnum, unique, numeric, index, jsonb, type AnyPgColumn,
} from "drizzle-orm/pg-core";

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
