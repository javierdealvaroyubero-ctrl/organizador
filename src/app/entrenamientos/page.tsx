import { getUserId } from "@/lib/data";
import { addDays, startOfWeek, todayISO } from "@/lib/dates";
import { goalsWithProgress } from "@/lib/goal-data";
import { db, schema } from "@/db";
import { and, eq } from "drizzle-orm";
import {
  getExercises, getExerciseStats, getPlannedTraining, getRoutines, getSessions, getSports, getTrainingOverview, getTrainingPlans, resolveOccurrence,
} from "@/lib/training-data";
import { ensureExerciseLibrary } from "@/server/training/service";
import { getPlan } from "@/server/training/ai";
import { Page } from "@/components/PageHeader";
import { TrainingApp, type LastSets } from "@/components/training/TrainingApp";
import { TRAINING_TABS, type TrainingTab } from "@/lib/training-tabs";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // la IA puede tardar

type SP = { tab?: string; occ?: string; fecha?: string; edit?: string; repeat?: string; routine?: string; sport?: string; plan?: string };

export default async function EntrenamientosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const userId = await getUserId();
  const today = todayISO();
  await ensureExerciseLibrary(userId);
  const tab: TrainingTab = TRAINING_TABS.some((t) => t.id === sp.tab) ? (sp.tab as TrainingTab) : "resumen";
  const [sports, routines, exercises] = await Promise.all([getSports(userId), getRoutines(userId), getExercises(userId)]);
  const base = { tab, today, sports, routines, exercises };

  if (tab === "resumen") {
    const [overview, cat] = await Promise.all([
      getTrainingOverview(userId, today),
      db.select({ id: schema.categories.id }).from(schema.categories).where(and(eq(schema.categories.userId, userId), eq(schema.categories.key, "entreno"))),
    ]);
    const catId = cat[0]?.id;
    const { picked } = await goalsWithProgress(userId, (g) => !!catId && g.categoryId === catId && !g.done && g.periodStart <= today);
    const goals = picked.filter((g) => g.periodEnd >= today);
    return <Page><TrainingApp {...base} overview={overview} goals={goals} /></Page>;
  }

  if (tab === "registrar") {
    const recent = await getSessions(userId, { from: addDays(today, -180), limit: 300 });
    const lastSets: LastSets = {};
    for (const s of recent) for (const x of s.sets) {
      if (!lastSets[x.exerciseId]) lastSets[x.exerciseId] = { date: s.date, sets: [] };
      if (lastSets[x.exerciseId].date === s.date) lastSets[x.exerciseId].sets.push({ reps: x.reps, weightKg: x.weightKg });
    }
    const fromOcc = sp.occ ? await resolveOccurrence(userId, sp.occ, sp.fecha && /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha) ? sp.fecha : today) : null;
    const editId = sp.edit ?? sp.repeat;
    const source = editId ? (await getSessions(userId, { ids: [editId] }))[0] ?? null : null;
    const planned = await getPlannedTraining(userId, addDays(today, -1), addDays(today, 1));
    return (
      <Page>
        <TrainingApp {...base} log={{ lastSets, fromOcc, source, mode: sp.edit ? "edit" : sp.repeat ? "repeat" : "new", routineId: sp.routine ?? null, sportId: sp.sport ?? null, planned }} />
      </Page>
    );
  }

  if (tab === "historial") {
    const sessions = await getSessions(userId, { sportId: sports.some((s) => s.id === sp.sport) ? sp.sport : undefined, limit: 200 });
    return <Page><TrainingApp {...base} history={{ sessions, sportId: sp.sport ?? null }} /></Page>;
  }

  if (tab === "progreso") {
    const [stats, sessions] = await Promise.all([getExerciseStats(userId), getSessions(userId, { from: addDays(startOfWeek(today), -7 * 25), limit: 1000 })]);
    return <Page><TrainingApp {...base} progress={{ stats, sessions }} /></Page>;
  }

  if (tab === "ia") {
    const [plans, plan] = await Promise.all([getTrainingPlans(userId), sp.plan ? getPlan(userId, sp.plan) : null]);
    return (
      <Page>
        <TrainingApp {...base} coach={{
          plans: plans.map((p) => ({ id: p.id, kind: p.kind, title: p.title, createdAt: p.createdAt.toISOString(), appliedAt: p.appliedAt?.toISOString() ?? null })),
          plan: plan ? { id: plan.id, kind: plan.kind, title: plan.title, params: plan.params, content: plan.content, appliedAt: plan.appliedAt?.toISOString() ?? null } : null,
          thisMonday: startOfWeek(today),
        }} />
      </Page>
    );
  }

  return <Page><TrainingApp {...base} /></Page>;
}
