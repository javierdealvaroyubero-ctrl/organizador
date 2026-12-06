import { getCategories, getSubjects, getUserId } from "@/lib/data";
import { isISODate, todayISO } from "@/lib/dates";
import { getAllGoals, getGoalLinks, goalsWithProgress } from "@/lib/goal-data";
import { LEVELS, periodStartOf, type GoalLevel } from "@/lib/goals";
import { Page } from "@/components/PageHeader";
import { GoalsApp, type GoalsView } from "@/components/goals/GoalsApp";

export const dynamic = "force-dynamic";

export default async function ObjetivosPage({ searchParams }: { searchParams: Promise<{ vista?: string; fecha?: string; objetivo?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const view: GoalsView = LEVELS.includes(sp.vista as GoalLevel) ? (sp.vista as GoalLevel) : "resumen";
  const date = sp.fecha && isISODate(sp.fecha) ? sp.fecha : today;
  const anchor = view === "resumen" ? today : periodStartOf(view, date);
  const openId = sp.objetivo && /^[0-9a-f-]{36}$/i.test(sp.objetivo) ? sp.objetivo : null;
  const userId = await getUserId();

  const pick = view === "resumen"
    ? (g: { level: GoalLevel; periodStart: string }) => g.periodStart === periodStartOf(g.level, today)
    : (g: { level: GoalLevel; periodStart: string }) => g.level === view && g.periodStart === anchor;
  const [{ all, picked }, everything, categories, subjects] = await Promise.all([
    goalsWithProgress(userId, (g) => pick(g) || g.id === openId), getAllGoals(userId), getCategories(userId), getSubjects(userId),
  ]);
  const links = await getGoalLinks(userId, all.map((g) => g.id));
  const order = { alta: 0, media: 1, baja: 2 } as const;
  const shown = picked.filter((g) => pick(g)).sort((a, b) => Number(a.progress.achieved) - Number(b.progress.achieved) || order[a.priority] - order[b.priority]);

  return (
    <Page>
      <GoalsApp view={view} anchor={anchor} today={today} picked={shown} all={all}
        options={everything.map((g) => ({ id: g.id, title: g.title, level: g.level, periodStart: g.periodStart }))}
        tasks={links.tasks} activities={links.activities} categories={categories} subjects={subjects} initialOpen={openId} />
    </Page>
  );
}
