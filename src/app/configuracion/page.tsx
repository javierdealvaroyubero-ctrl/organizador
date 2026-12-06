import { countDemo, getAvailability, getCategories, getPreferences, getSubjects, getUserId } from "@/lib/data";
import { Page, PageHeader } from "@/components/PageHeader";
import { ColorList, PlanningForm, PreferencesForm } from "@/components/SettingsForms";
import { DemoControls } from "@/components/DemoButtons";
import { authEnabled } from "@/lib/supabase/config";
import { currentAuthUser } from "@/lib/supabase/server";
import { signOutAction } from "@/app/login/actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const userId = await getUserId();
  const [prefs, cats, subjects, demo, avail, account] = await Promise.all([
    getPreferences(userId), getCategories(userId), getSubjects(userId), countDemo(userId), getAvailability(userId),
    authEnabled() ? currentAuthUser() : null,
  ]);
  return (
    <Page>
      <PageHeader title="Configuración" />
      <section className="card flex flex-col gap-3"><h2 className="text-[15px] font-semibold">Calendario</h2><PreferencesForm prefs={prefs} /></section>
      <section className="card flex flex-col gap-3"><h2 className="text-[15px] font-semibold">Planificación: cuándo estás disponible</h2>
        <PlanningForm windows={avail.map((a) => ({ weekday: a.weekday, startMin: a.startMin, endMin: a.endMin }))} breakMin={prefs.breakMin} maxPlannedMinPerDay={prefs.maxPlannedMinPerDay} dayStartMin={prefs.dayStartMin} dayEndMin={prefs.dayEndMin} />
      </section>
      <section className="card flex flex-col gap-3"><h2 className="text-[15px] font-semibold">Colores de las categorías</h2><ColorList kind="category" items={cats} /></section>
      <section className="card flex flex-col gap-3"><h2 className="text-[15px] font-semibold">Colores de las asignaturas</h2><p className="-mt-1 text-xs text-muted">Se usan para las clases del horario escolar.</p><ColorList kind="subject" items={subjects} /></section>
      <section className="card flex flex-col gap-2">
        <h2 className="text-[15px] font-semibold">Asistente de IA</h2>
        <p className="text-sm">Hará directamente los cambios sencillos y claros, y te pedirá confirmación si hay conflictos, varias actividades afectadas o un horario recurrente.</p>
        <p className="text-xs text-muted">La clave de la API se guarda en el servidor, nunca en el navegador. Se configura en la Fase 6.</p>
      </section>
      <section className="card flex flex-col gap-3"><h2 className="text-[15px] font-semibold">Datos</h2><DemoControls count={demo} /></section>
      {account && (
        <section className="card flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold">Cuenta</h2>
          <p className="text-sm">Has entrado como <strong>{account.email}</strong>.</p>
          <form action={signOutAction}><button className="btn">Cerrar sesión</button></form>
        </section>
      )}
    </Page>
  );
}
