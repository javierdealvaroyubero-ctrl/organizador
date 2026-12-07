import { getUserId } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { getSubjectsOverview } from "@/lib/study-data";
import { Page } from "@/components/PageHeader";
import { SubjectsHome } from "@/components/study/SubjectsHome";

export const dynamic = "force-dynamic";

export default async function EstudiosPage() {
  const userId = await getUserId();
  const today = todayISO();
  const data = await getSubjectsOverview(userId, today);
  return <Page><SubjectsHome {...data} today={today} /></Page>;
}
