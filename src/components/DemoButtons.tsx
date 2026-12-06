"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { clearDemo, loadDemo } from "@/app/actions";
import { useHydrated } from "./useHydrated";

export function LoadDemoButton() {
  const [pending, setPending] = useState(false);
  const ready = useHydrated();
  const router = useRouter();
  return <button className="btn btn-primary" disabled={pending || !ready} onClick={async () => { setPending(true); await loadDemo(); setPending(false); router.refresh(); }}>{pending ? "Cargando…" : "Cargar datos de demostración"}</button>;
}

export function DemoControls({ count }: { count: number }) {
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const run = async (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) => {
    setPending(true);
    try { const r = await fn(); setMsg(r.ok ? r.message ?? null : r.error ?? "No se ha podido guardar."); }
    catch { setMsg("No se ha podido conectar. Inténtalo de nuevo."); }
    finally { setPending(false); setConfirm(false); router.refresh(); }
  };
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const ready = useHydrated();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{count ? `Hay ${count} elementos de demostración cargados.` : "No hay datos de demostración."}</p>
      <div className="flex flex-wrap gap-2">
        {count > 0 && (
          <button className="btn btn-danger" disabled={pending || !ready} onClick={() => {
            if (!confirm) { setConfirm(true); return; }
            run(clearDemo);
          }}>{confirm ? "¿Seguro? Pulsa otra vez para borrar" : "Eliminar datos de demostración"}</button>
        )}
        <button className="btn" disabled={pending || !ready} onClick={() => run(loadDemo)}>
          {count ? "Volver a cargar la demostración" : "Cargar datos de demostración"}
        </button>
      </div>
      <p role="status" className="min-h-4 text-xs text-emerald-700">{pending ? "Guardando…" : msg}</p>
      <p className="text-xs text-muted">Solo se borra lo marcado como demostración. Lo que hayas creado tú no se toca.</p>
    </div>
  );
}
