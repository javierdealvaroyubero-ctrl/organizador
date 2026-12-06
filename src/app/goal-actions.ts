"use server";

import type { CalResult } from "@/server/calendar";
import {
  copyGoalToNextPeriod, createGoal, deleteGoal, logGoalProgress, planGoalBlocks, saveReview, setGoalDone, updateGoal,
  type GoalInput, type GoalPatch,
} from "@/server/goals";
import { guard } from "./guard";

/** Acciones de objetivos para la interfaz: solo llaman a los servicios, que lo validan todo. */

export async function createGoalAction(input: GoalInput): Promise<CalResult> {
  return guard((u) => createGoal(u, input));
}
export async function updateGoalAction(id: string, patch: GoalPatch): Promise<CalResult> {
  return guard((u) => updateGoal(u, id, patch));
}
export async function deleteGoalAction(id: string): Promise<CalResult> {
  return guard((u) => deleteGoal(u, id));
}
export async function setGoalDoneAction(id: string, done: boolean): Promise<CalResult> {
  return guard((u) => setGoalDone(u, id, !!done));
}
export async function logGoalProgressAction(id: string, value: number): Promise<CalResult> {
  return guard((u) => logGoalProgress(u, id, Number(value)));
}
export async function copyGoalAction(id: string): Promise<CalResult> {
  return guard((u) => copyGoalToNextPeriod(u, id));
}
export async function planGoalBlocksAction(id: string, blockMin: number): Promise<CalResult> {
  return guard((u) => planGoalBlocks(u, id, Number(blockMin)));
}
export async function saveReviewAction(weekStart: string, notes: string): Promise<CalResult> {
  return guard((u) => saveReview(u, weekStart, String(notes ?? "")), false);
}
