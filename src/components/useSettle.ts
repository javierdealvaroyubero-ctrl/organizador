"use client";

import { useCallback, useState } from "react";

/**
 * Tras guardar, la respuesta de la acción ya trae la pantalla actualizada (revalidatePath).
 * Con la versión de React que incluye Next 15.5, a veces esa actualización se queda pendiente hasta
 * el siguiente renderizado (hasta ~10 s en las pruebas; error conocido de React: facebook/react#35399).
 * Forzar un par de renderizados poco después hace que se aplique al momento. Quitar al actualizar Next/React.
 */
export function useSettle() {
  const [, setTick] = useState(0);
  return useCallback(() => {
    for (const ms of [50, 300, 1000]) setTimeout(() => setTick((n) => n + 1), ms);
  }, []);
}
