"use server";

import type { CalResult } from "@/server/calendar";
import {
  createExercise, createRoutine, createSport, deleteExercise, deleteRoutine, deleteSession, deleteSport, logSession,
  scheduleTraining, updateExercise, updateRoutine, updateSession, updateSport,
} from "@/server/training/service";
import { applyRoutinePlan, applyWeekPlan, deletePlan, generateRoutines, generateWeekPlan, type PlanResult } from "@/server/training/ai";
import { todayISO } from "@/lib/dates";
import { guard } from "./guard";

/** Acciones de Entrenamientos para la interfaz: solo llaman a los servicios, que lo validan todo. */
type In<F> = F extends (u: string, ...a: infer A) => unknown ? A : never;

export async function createSportAction(...a: In<typeof createSport>): Promise<CalResult> { return guard((u) => createSport(u, ...a)); }
export async function updateSportAction(...a: In<typeof updateSport>): Promise<CalResult> { return guard((u) => updateSport(u, ...a)); }
export async function deleteSportAction(id: string): Promise<CalResult> { return guard((u) => deleteSport(u, id)); }
export async function createExerciseAction(...a: In<typeof createExercise>): Promise<CalResult> { return guard((u) => createExercise(u, ...a)); }
export async function updateExerciseAction(...a: In<typeof updateExercise>): Promise<CalResult> { return guard((u) => updateExercise(u, ...a)); }
export async function deleteExerciseAction(id: string): Promise<CalResult> { return guard((u) => deleteExercise(u, id)); }
export async function createRoutineAction(...a: In<typeof createRoutine>): Promise<CalResult> { return guard((u) => createRoutine(u, ...a)); }
export async function updateRoutineAction(...a: In<typeof updateRoutine>): Promise<CalResult> { return guard((u) => updateRoutine(u, ...a)); }
export async function deleteRoutineAction(id: string): Promise<CalResult> { return guard((u) => deleteRoutine(u, id)); }
export async function scheduleTrainingAction(...a: In<typeof scheduleTraining>): Promise<CalResult> { return guard((u) => scheduleTraining(u, ...a)); }
export async function logSessionAction(...a: In<typeof logSession>): Promise<CalResult> { return guard((u) => logSession(u, ...a)); }
export async function updateSessionAction(...a: In<typeof updateSession>): Promise<CalResult> { return guard((u) => updateSession(u, ...a)); }
export async function deleteSessionAction(id: string): Promise<CalResult> { return guard((u) => deleteSession(u, id)); }

export async function generateRoutinesAction(input: Parameters<typeof generateRoutines>[1]): Promise<PlanResult> { return guard((u) => generateRoutines(u, input, todayISO()), false); }
export async function generateWeekPlanAction(input: Parameters<typeof generateWeekPlan>[1]): Promise<PlanResult> { return guard((u) => generateWeekPlan(u, input, todayISO()), false); }
export async function applyRoutinePlanAction(planId: string): Promise<CalResult> { return guard((u) => applyRoutinePlan(u, planId)); }
export async function applyWeekPlanAction(planId: string, mode: "semana" | "cada_semana"): Promise<CalResult> { return guard((u) => applyWeekPlan(u, planId, mode)); }
export async function deletePlanAction(planId: string) { return guard((u) => deletePlan(u, planId)); }
