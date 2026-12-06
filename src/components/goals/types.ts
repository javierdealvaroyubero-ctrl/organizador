import type { GoalLevel, GoalMetric, GoalProgress } from "@/lib/goals";

export type GoalItem = {
  id: string; level: GoalLevel; title: string; parentId: string | null; measurable: boolean; target: string | null; unit: string | null;
  metric: GoalMetric; current: string; categoryId: string | null; subjectId: string | null; periodStart: string; periodEnd: string;
  deadline: string | null; priority: "alta" | "media" | "baja"; notes: string | null; done: boolean; progress: GoalProgress;
};
export type GoalOption = { id: string; title: string; level: GoalLevel; periodStart: string };
export type GoalTask = { id: string; title: string; priority: "alta" | "media" | "baja"; done: boolean; dueDate: string | null; goalId: string | null };
export type GoalActivity = { id: string; title: string; date: string | null; startMin: number | null; durationMin: number; done: boolean; goalId: string | null };

export const METRIC_LABEL: Record<GoalMetric, string> = {
  manual: "Lo apunto yo", horas: "Horas completadas en el calendario", sesiones: "Sesiones completadas (actividades)", tareas: "Tareas de este objetivo completadas",
};
