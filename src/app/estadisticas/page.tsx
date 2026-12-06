import { ComingSoon, Page, PageHeader } from "@/components/PageHeader";

export default function EstadisticasPage() {
  return (
    <Page>
      <PageHeader title="Estadísticas" />
      <ComingSoon phase={7}>Cumplimiento de objetivos, horas de estudio, entrenamientos y hábitos, con comparaciones entre semanas y meses. Solo con datos reales de la aplicación.</ComingSoon>
    </Page>
  );
}
