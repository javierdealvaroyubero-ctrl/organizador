"use client";

import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { formatMinutes, longDate } from "@/lib/dates";
import type { ToastState } from "./useCalendarMutation";

/** Aviso inferior tras cada cambio: qué se ha hecho, solapes que han quedado y botón para deshacer. */
export function Toast({ toast, onClose, onUndo, busy, inline = false }: {
  toast: ToastState; onClose: () => void; onUndo: (id: string) => void; busy: boolean;
  /** Dentro de un panel (en su franja inferior), para no tapar sus botones. */
  inline?: boolean;
}) {
  const sticky = toast?.kind === "error" || (toast?.kind === "ok" && toast.conflicts.length > 0);
  useEffect(() => {
    if (!toast || sticky) return;
    const t = setTimeout(onClose, 9000);
    return () => clearTimeout(t);
  }, [toast, sticky, onClose]);
  if (!toast) return null;
  return (
    <div role={toast.kind === "error" ? "alert" : "status"} data-testid="toast"
      className={inline ? "flex items-start gap-3 rounded-2xl bg-[#1f2128] px-4 py-3 text-sm text-white"
        : "fixed inset-x-3 bottom-20 z-[70] mx-auto flex max-w-xl items-start gap-3 rounded-2xl bg-[#1f2128] px-4 py-3 text-sm text-white shadow-2xl md:bottom-6"}>
      {toast.kind === "error" ? <AlertTriangle size={18} className="mt-0.5 flex-none text-red-300" aria-hidden /> : <CheckCircle2 size={18} className="mt-0.5 flex-none text-emerald-300" aria-hidden />}
      <div className="min-w-0 flex-1">
        <p>{toast.message}</p>
        {toast.kind === "ok" && toast.conflicts.length > 0 && (
          <ul className="mt-1.5 flex max-h-[35dvh] flex-col gap-0.5 overflow-y-auto text-amber-200">
            {toast.conflicts.slice(0, 3).map((c, i) => (
              <li key={i} className="flex gap-1.5"><AlertTriangle size={14} className="mt-0.5 flex-none" aria-hidden />
                «{c.with}» se solapa con «{c.title}» ({longDate(c.date).toLowerCase()}, {formatMinutes(c.startMin)}–{formatMinutes(c.startMin + c.durationMin)}).</li>
            ))}
            {toast.conflicts.length > 3 && <li className="pl-5">Y {toast.conflicts.length - 3} {toast.conflicts.length - 3 === 1 ? "solape más" : "solapes más"} (los verás marcados en el calendario).</li>}
            <li className="pl-5 text-amber-100/90">No se ha movido nada: decide tú cuál cambiar.</li>
          </ul>
        )}
      </div>
      {toast.kind === "ok" && toast.changeId && (
        <button className="h-8 flex-none rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25 disabled:opacity-50" disabled={busy} onClick={() => onUndo(toast.changeId!)}>Deshacer</button>
      )}
      <button className="flex size-8 flex-none items-center justify-center rounded-lg hover:bg-white/15" onClick={onClose} aria-label="Cerrar aviso"><X size={16} /></button>
    </div>
  );
}
