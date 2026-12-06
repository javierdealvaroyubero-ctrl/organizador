"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { savePreferences, setCategoryColor, setSubjectColor } from "@/app/actions";
import { formatMinutes } from "@/lib/dates";
import { useHydrated } from "./useHydrated";

export function PreferencesForm({ prefs }: { prefs: { dayStartMin: number; dayEndMin: number; slotMinutes: number } }) {
  const [v, setV] = useState(prefs);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const ready = useHydrated();
  const router = useRouter();
  const update = async (patch: Partial<typeof v>) => {
    const prev = v, next = { ...v, ...patch };
    setV(next);
    setPending(true);
    try {
      const r = await savePreferences({ ...next, slotMinutes: next.slotMinutes as 15 | 30 | 60 });
      if (r.ok) { setMsg({ ok: true, text: r.message ?? "Guardado." }); router.refresh(); }
      else { setV(prev); setMsg({ ok: false, text: r.error }); }
    } catch { setV(prev); setMsg({ ok: false, text: "No se ha podido guardar. Inténtalo de nuevo." }); }
    finally { setPending(false); }
  };
  const sel = "input w-auto h-9 text-[13px] disabled:opacity-60";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">Empieza a las
          <select disabled={!ready} className={sel} value={v.dayStartMin} onChange={(e) => update({ dayStartMin: Number(e.target.value) })}>
            {[5, 6, 7, 8, 9].map((h) => <option key={h} value={h * 60}>{formatMinutes(h * 60)}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">Termina a las
          <select disabled={!ready} className={sel} value={v.dayEndMin} onChange={(e) => update({ dayEndMin: Number(e.target.value) })}>
            {[22, 23, 24, 25, 26].map((h) => <option key={h} value={h * 60}>{formatMinutes(h * 60)}{h > 24 ? " (día siguiente)" : ""}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">Intervalo
          <select disabled={!ready} className={sel} value={v.slotMinutes} onChange={(e) => update({ slotMinutes: Number(e.target.value) as 15 | 30 | 60 })}>
            {[15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
      </div>
      <p role="status" className={`min-h-4 text-xs ${msg?.ok === false ? "text-red-700" : "text-emerald-700"}`}>{pending ? "Guardando…" : msg?.text}</p>
    </div>
  );
}

export function ColorList({ items, kind }: { items: { id: string; name: string; color: string }[]; kind: "category" | "subject" }) {
  const [error, setError] = useState<string | null>(null);
  const ready = useHydrated();
  const router = useRouter();
  if (!items.length) return <p className="text-sm text-muted">Todavía no hay asignaturas. Se crean en Estudios (Fase 4) o con los datos de demostración.</p>;
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2.5">
        {items.map((it) => (
          <label key={it.id} className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-line px-2.5 py-2 text-[13.5px]">
            <input type="color" disabled={!ready} defaultValue={it.color} aria-label={`Color de ${it.name}`} className="size-[30px] cursor-pointer border-0 bg-transparent p-0"
              onChange={async (e) => { const c = e.target.value; try { const r = kind === "category" ? await setCategoryColor(it.id, c) : await setSubjectColor(it.id, c); setError(r.ok ? null : r.error); if (r.ok) router.refresh(); } catch { setError("No se ha podido guardar el color."); } }} />
            {it.name}
          </label>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </>
  );
}
