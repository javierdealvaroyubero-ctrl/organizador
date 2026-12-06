"use client";

import { useCallback, useState } from "react";
import type { CalResult, ConflictNote } from "@/server/calendar";
import { undoAction } from "@/app/calendar-actions";
import { useSettle } from "../useSettle";

export type ToastState =
  | { kind: "ok"; message: string; conflicts: ConflictNote[]; changeId: string | null }
  | { kind: "error"; message: string }
  | null;

/** Ejecuta un cambio, muestra el resultado (con «Deshacer») y refresca la pantalla. */
export function useCalendarMutation() {
  const [toast, setToast] = useState<ToastState>(null);
  const [busy, setBusy] = useState(false);
  const settle = useSettle();

  const run = useCallback(async (fn: () => Promise<CalResult>): Promise<CalResult | null> => {
    setBusy(true);
    try {
      const r = await fn();
      if (r.ok) {
        setToast({ kind: "ok", message: r.message, conflicts: r.conflicts, changeId: r.changeId });
        settle();
      } else setToast({ kind: "error", message: r.error });
      return r;
    } catch {
      setToast({ kind: "error", message: "No se ha podido guardar. Revisa la conexión e inténtalo de nuevo." });
      return null;
    } finally {
      setBusy(false);
    }
  }, [settle]);

  const undo = useCallback(async (changeId: string) => {
    setBusy(true);
    try {
      const r = await undoAction(changeId);
      setToast(r.ok ? { kind: "ok", message: r.message, conflicts: [], changeId: null } : { kind: "error", message: r.error });
      if (r.ok) settle();
    } catch {
      setToast({ kind: "error", message: "No se ha podido deshacer. Inténtalo de nuevo." });
    } finally {
      setBusy(false);
    }
  }, [settle]);

  return { run, undo, toast, setToast, busy };
}
