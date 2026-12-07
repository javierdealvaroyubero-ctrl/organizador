// Constantes compartidas entre la página (servidor) y los componentes de Estudios (cliente).
export const TABS = [
  { id: "resumen", label: "Resumen" }, { id: "temas", label: "Temas" }, { id: "examenes", label: "Exámenes" },
  { id: "material", label: "Material" }, { id: "ia", label: "Estudiar con IA" }, { id: "chat", label: "Chat" }, { id: "historial", label: "Historial" },
] as const;
export type Tab = (typeof TABS)[number]["id"];

export const KIND_LABEL: Record<string, string> = { resumen: "Resumen", test: "Test", examen: "Examen", ejercicios: "Ejercicios", explicacion: "Explicación", correccion: "Corrección" };
