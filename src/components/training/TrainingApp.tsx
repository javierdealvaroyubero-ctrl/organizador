"use client";

import Link from "next/link";
import clsx from "clsx";
import type { SportMetric } from "@/lib/training";
import { TRAINING_TABS, type TrainingTab } from "@/lib/training-tabs";
import type { CalResult } from "@/server/calendar";
import type { ExercisePoint, ExerciseStats, PlannedTraining, RoutineRow, SessionRow } from "@/lib/training-data";
import { PageHeader } from "../PageHeader";
import { Toast } from "../calendar/Toast";
import { useCalendarMutation } from "../calendar/useCalendarMutation";
import type { GoalItem } from "../goals/types";
import { Overview } from "./Overview";
import { LogForm } from "./LogForm";
import { Routines } from "./Routines";
import { History } from "./History";
import { Progress } from "./Progress";
import { Sports } from "./Sports";
import { Coach } from "./Coach";

export type Sport = {
  id: string; name: string; kind: string; level: string; goal: string | null; daysPerWeek: number | null; minutesPerSession: number | null;
  experience: string | null; preferences: string | null; limitations: string | null; metrics: SportMetric[]; color: string;
};
export type Exercise = { id: string; name: string; muscleGroup: string; equipment: string | null; notes: string | null; targetKg: number | null; targetReps: number | null };
export type Run = (fn: () => Promise<CalResult>) => Promise<CalResult | null>;
export type LastSets = Record<string, { date: string; sets: { reps: number; weightKg: number | null }[] }>;
export type { ExercisePoint, ExerciseStats, PlannedTraining, RoutineRow, SessionRow };

export type Overview = {
  monday: string; sunday: string; week: SessionRow[]; planned: PlannedTraining[]; minutes: number; prevMinutes: number; streak: number;
  recovery: { group: string; lastDate: string | null; days: number | null; status: "fresco" | "recuperando" | "cargado" }[];
};
export type LogData = {
  lastSets: LastSets; fromOcc: PlannedTraining | null; source: SessionRow | null; mode: "new" | "edit" | "repeat";
  routineId: string | null; sportId: string | null; planned: PlannedTraining[];
};
export type PlanSummary = { id: string; kind: string; title: string; createdAt: string; appliedAt: string | null };
export type PlanFull = { id: string; kind: string; title: string; params: unknown; content: unknown; appliedAt: string | null };

export function TrainingApp(p: {
  tab: TrainingTab; today: string; sports: Sport[]; routines: RoutineRow[]; exercises: Exercise[];
  overview?: Overview; goals?: GoalItem[]; log?: LogData; history?: { sessions: SessionRow[]; sportId: string | null };
  progress?: { stats: ExerciseStats[]; sessions: SessionRow[] }; coach?: { plans: PlanSummary[]; plan: PlanFull | null; thisMonday: string };
}) {
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const common = { today: p.today, sports: p.sports, routines: p.routines, exercises: p.exercises, run, busy };
  return (
    <>
      <PageHeader title="Entrenamientos" subtitle="Gimnasio y todos tus deportes, con su historial y su progreso" />
      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-line" aria-label="Secciones de entrenamientos">
        {TRAINING_TABS.map((t) => (
          <Link key={t.id} href={`/entrenamientos?tab=${t.id}`} aria-current={t.id === p.tab ? "page" : undefined}
            className={clsx("whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium", t.id === p.tab ? "bg-brand text-white" : "text-[#3b3e47] hover:bg-[#f4f4f7]")}>{t.label}</Link>
        ))}
      </nav>
      {p.tab === "resumen" && p.overview && <Overview {...common} data={p.overview} goals={p.goals ?? []} />}
      {p.tab === "registrar" && p.log && <LogForm {...common} data={p.log} />}
      {p.tab === "rutinas" && <Routines {...common} />}
      {p.tab === "historial" && p.history && <History {...common} sessions={p.history.sessions} sportId={p.history.sportId} />}
      {p.tab === "progreso" && p.progress && <Progress {...common} stats={p.progress.stats} sessions={p.progress.sessions} />}
      {p.tab === "deportes" && <Sports {...common} />}
      {p.tab === "ia" && p.coach && <Coach {...common} {...p.coach} />}
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={undo} busy={busy} />
    </>
  );
}

export type Common = { today: string; sports: Sport[]; routines: RoutineRow[]; exercises: Exercise[]; run: Run; busy: boolean };

export const card = "card flex flex-col gap-3";
export const h2 = "text-[15px] font-semibold";

/** Primeros pasos cuando aún no hay deportes. */
export function NoSports() {
  return (
    <div className="card flex flex-col gap-2 text-sm">
      <p className="font-medium">Empieza añadiendo tus deportes.</p>
      <p className="text-muted">Gimnasio, correr, fútbol, natación… Para cada uno indica tu nivel, cuántos días entrenas y tus objetivos: así el historial, el progreso y la IA se adaptan a ti.</p>
      <Link className="btn btn-primary self-start" href="/entrenamientos?tab=deportes">Añadir un deporte</Link>
    </div>
  );
}
