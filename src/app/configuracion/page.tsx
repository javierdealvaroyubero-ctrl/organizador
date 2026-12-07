import { countDemo, getAvailability, getCategories, getPreferences, getSubjects, getUserId } from "@/lib/data";
import { Page, PageHeader } from "@/components/PageHeader";
import { AiSettings, ColorList, PlanningForm, PreferencesForm } from "@/components/SettingsForms";
import { AI_MODELS } from "@/server/ai/client";
import { aiSetup } from "@/server/ai/status";
import { Download } from "lucide-react";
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
      <section className="card flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">Inteligencia artificial</h2>
        <AiSettings model={prefs.aiModel} models={AI_MODELS.map((m) => ({ id: m.id, label: m.label }))} setup={aiSetup().text} />
        <ul className="list-disc pl-5 text-xs leading-relaxed text-muted">
          <li>La clave de la IA se guarda en el servidor y nunca llega al navegador.</li>
          <li>El asistente no tiene acceso libre a tus datos: solo usa funciones concretas (consultar la agenda, crear una tarea, mover una actividad…) que lo validan todo.</li>
          <li>Hace al momento los cambios sencillos, y siempre se pueden deshacer. Te pide confirmación para borrar, marcar festivos, reorganizar la semana, crear horarios que se repiten y cualquier cambio que se solape con otra actividad.</li>
        </ul>
      </section>
      <section className="card flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">Datos</h2>
        <DemoControls count={demo} />
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <a className="btn" href="/api/exportar" download><Download size={15} aria-hidden />Descargar copia de mis datos</a>
          <span className="text-xs text-muted">Un archivo con todo lo que has guardado (calendario, tareas, objetivos, estudios, entrenamientos y conversaciones).</span>
        </div>
      </section>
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
