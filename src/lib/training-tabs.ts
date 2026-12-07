// Pestañas de Entrenamientos (compartidas entre la página del servidor y los componentes de cliente).
export const TRAINING_TABS = [
  { id: "resumen", label: "Resumen" }, { id: "registrar", label: "Registrar" }, { id: "rutinas", label: "Rutinas" },
  { id: "historial", label: "Historial" }, { id: "progreso", label: "Progreso" }, { id: "deportes", label: "Deportes" }, { id: "ia", label: "Plan con IA" },
] as const;
export type TrainingTab = (typeof TRAINING_TABS)[number]["id"];
