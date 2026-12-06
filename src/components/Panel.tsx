"use client";

import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";

/** Panel lateral (abajo a pantalla completa en el móvil) con cabecera, contenido y pie. */
export function Shell({ children, onClose, badge, footer, label = "Detalles de la actividad" }: {
  children: React.ReactNode; onClose: () => void; badge: React.ReactNode; footer?: React.ReactNode; label?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <button aria-label="Cerrar" tabIndex={-1} onClick={onClose} className="fixed inset-0 z-40 bg-black/25 md:bg-black/10" />
      <aside aria-label={label} className="fixed inset-y-0 right-0 bottom-16 z-50 flex w-full flex-col bg-white shadow-2xl md:bottom-0 md:w-[420px]">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          {badge}
          <span className="flex-1" />
          <button className="btn border-transparent px-2" onClick={onClose} aria-label="Cerrar detalles"><X size={18} /></button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t border-line p-2">{footer}</div>}
      </aside>
    </>
  );
}

/** Botón que pide una segunda pulsación antes de borrar. */
export function ConfirmButton({ children, confirm, onConfirm, disabled, small }: {
  children: React.ReactNode; confirm: string; onConfirm: () => void; disabled?: boolean; small?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-2 text-[13px] text-red-800">
      {confirm}
      <button className="btn btn-danger h-8" disabled={disabled} onClick={() => { setArmed(false); onConfirm(); }}>Sí, eliminar</button>
      <button className="btn h-8" onClick={() => setArmed(false)}>No</button>
    </span>
  ) : (
    <button className={`btn btn-danger ${small ? "h-8" : ""}`} disabled={disabled} onClick={() => setArmed(true)}><Trash2 size={15} aria-hidden />{children}</button>
  );
}

export const fieldLabel = "flex flex-col gap-1 text-[12.5px] font-medium text-[#3b3e47]";
