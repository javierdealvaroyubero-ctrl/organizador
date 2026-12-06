import { ComingSoon, Page, PageHeader } from "@/components/PageHeader";

export default function EntrenamientosPage() {
  return (
    <Page>
      <PageHeader title="Entrenamientos" />
      <ComingSoon phase={5}>Gimnasio con rutinas, series, repeticiones, pesos, descansos e historial; y cualquier otro deporte con sus propias métricas. La planificación tiene en cuenta todos tus deportes y el descanso.</ComingSoon>
    </Page>
  );
}
