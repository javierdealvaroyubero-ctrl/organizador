import { ComingSoon, Page, PageHeader } from "@/components/PageHeader";

export default function ObjetivosPage() {
  return (
    <Page>
      <PageHeader title="Objetivos" />
      <ComingSoon phase={3}>Objetivos diarios, semanales, mensuales y anuales conectados entre sí. El progreso se calcula con tus datos reales (horas de estudio, entrenamientos, tareas) y hay una revisión semanal.</ComingSoon>
    </Page>
  );
}
