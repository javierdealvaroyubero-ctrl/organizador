import { getCategories, getOccurrences, getPreferences, getSubjects, getUserId } from "@/lib/data";
import { addDays, isISODate, startOfWeek, todayISO } from "@/lib/dates";
import { WeekView } from "@/components/WeekView";

export const dynamic = "force-dynamic";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const { semana } = await searchParams;
  const today = todayISO();
  const anchor = semana && isISODate(semana) ? semana : today;
  const mon = startOfWeek(anchor);
  const userId = await getUserId();
  const [prefs, cats, subjects, occ] = await Promise.all([getPreferences(userId), getCategories(userId), getSubjects(userId), getOccurrences(userId, mon, addDays(mon, 6))]);
  return <WeekView monday={mon} today={today} prefs={prefs} categories={cats} subjects={subjects} occurrences={occ} />;
}
