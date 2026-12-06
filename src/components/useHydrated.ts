"use client";
import { useSyncExternalStore } from "react";

/**
 * true cuando la página ya es interactiva. Los botones que guardan datos se desactivan hasta entonces:
 * un clic durante la carga podía guardar el cambio sin que la pantalla lo reflejara.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(() => () => {}, () => true, () => false);
}
