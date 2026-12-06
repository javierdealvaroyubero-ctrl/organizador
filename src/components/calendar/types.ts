import type { AllDayItem, Occurrence } from "@/lib/occurrences";
import type { ProposalItem } from "@/server/planning";
import type { Placement, PlanResult } from "@/lib/planner";

export type Cat = { id: string; key: string; name: string; color: string };
export type Subj = { id: string; name: string; color: string };
export type Prefs = { dayStartMin: number; dayEndMin: number; slotMinutes: number };
export type LinkedTask = { id: string; title: string; priority: "alta" | "media" | "baja"; done: boolean; activityId: string | null };
/** Datos extra de las actividades (no series) que el panel de detalles necesita. */
export type ActivityMeta = { id: string; notes: string | null; priority: "alta" | "media" | "baja"; dueDate: string | null; goalId: string | null };
export type BacklogItem = { id: string; title: string; categoryId: string; subjectId: string | null; durationMin: number; priority: "alta" | "media" | "baja"; dueDate: string | null };
export type ProposalState = { result: PlanResult; items: ProposalItem[]; explanation: string; placements: Placement[]; mode: "pendientes" | "reorganizar" };
export type Selection = { type: "occ"; key: string } | { type: "allday"; id: string };
export type { AllDayItem, Occurrence };

export const KIND_LABEL = { recurrente: "Recurrente", puntual: "Puntual", planificable: "Planificable" } as const;
export const PRIO_LABEL = { alta: "Alta", media: "Media", baja: "Baja" } as const;
