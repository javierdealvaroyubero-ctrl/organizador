import { ComingSoon, Page, PageHeader } from "@/components/PageHeader";

export default function AsistentePage() {
  return (
    <Page>
      <PageHeader title="Asistente" />
      <ComingSoon phase={6}>Un asistente conectado a la aplicación que entiende frases como «el lunes es festivo» o «organízame la semana», consulta tus datos y hace los cambios, pidiendo confirmación cuando son importantes.</ComingSoon>
    </Page>
  );
}
