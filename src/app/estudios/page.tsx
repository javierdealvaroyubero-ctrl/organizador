import { getSubjects, getUserId } from "@/lib/data";
import { ComingSoon, Page, PageHeader } from "@/components/PageHeader";

export const dynamic = "force-dynamic";

export default async function StudyPage() {
  const subjects = await getSubjects(await getUserId());
  return (
    <Page>
      <PageHeader title="Estudios" />
      {subjects.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
          {subjects.map((s) => (
            <div key={s.id} className="card flex items-center gap-2.5 p-4"><span className="size-3 rounded-full" style={{ background: s.color }} /><span className="font-semibold">{s.name}</span></div>
          ))}
        </div>
      ) : <p className="text-sm text-muted">Aún no tienes asignaturas.</p>}
      <ComingSoon phase={4}>Asignaturas con temas, exámenes, tareas y material (PDF, documentos, fotos de apuntes). Herramientas de IA: resúmenes, test, ejercicios similares, explicaciones, modo examen, corrección, repaso de errores y chat con tus apuntes.</ComingSoon>
    </Page>
  );
}
