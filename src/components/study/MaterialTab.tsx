"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileImage, FileText, FileType2, Sparkles, Upload } from "lucide-react";
import clsx from "clsx";
import { addTextMaterialAction, deleteMaterialAction, readMaterialAction, updateMaterialAction } from "@/app/study-actions";
import { ConfirmButton, fieldLabel } from "../Panel";
import { useHydrated } from "../useHydrated";
import { useSettle } from "../useSettle";
import type { Run } from "./SubjectApp";

export type MaterialRow = {
  id: string; title: string; kind: string; mimeType: string; sizeBytes: number; topicId: string | null; storagePath: string | null;
  textStatus: string; textChars: number; pages: number | null; error: string | null; createdAt: string;
};

const ICON: Record<string, typeof FileText> = { pdf: FileType2, documento: FileText, texto: FileText, imagen: FileImage };
const STATUS: Record<string, [string, string]> = {
  listo: ["Listo para la IA", "bg-emerald-100 text-emerald-800"],
  pendiente: ["Falta leerlo con la IA", "bg-amber-100 text-amber-800"],
  sin_texto: ["Sin texto", "bg-gray-200 text-gray-700"],
  error: ["No se pudo leer", "bg-red-100 text-red-800"],
};

/** Reduce las fotos grandes en el propio móvil antes de subirlas (más rápido y dentro del límite de 4 MB). */
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.size < 900_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function MaterialTab({ subjectId, topics, materials, run, busy }: {
  subjectId: string; topics: { id: string; name: string }[]; materials: MaterialRow[]; run: Run; busy: boolean;
}) {
  const ready = useHydrated();
  const settle = useSettle();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [topicId, setTopicId] = useState("");
  const [title, setTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [paste, setPaste] = useState<{ title: string; text: string } | null>(null);
  const [filter, setFilter] = useState("");

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    const files = Array.from(fileRef.current?.files ?? []);
    if (!files.length) return setMsg({ ok: false, text: "Elige uno o varios archivos." });
    setUploading(true);
    setMsg(null);
    const results: string[] = [];
    let allOk = true;
    for (const original of files) {
      const file = await shrinkImage(original);
      if (file.size > 4 * 1024 * 1024) { allOk = false; results.push(`«${original.name}» pesa más de 4 MB.`); continue; }
      const fd = new FormData();
      fd.set("file", file);
      fd.set("subjectId", subjectId);
      fd.set("topicId", topicId);
      fd.set("title", files.length === 1 ? title : "");
      try {
        const res = await fetch("/api/materiales", { method: "POST", body: fd });
        const r = await res.json().catch(() => ({ ok: false, error: res.status === 413 ? "El archivo es demasiado grande." : "No se ha podido subir." }));
        if (!r.ok) allOk = false;
        results.push(r.ok ? r.message : `«${original.name}»: ${r.error}`);
      } catch {
        allOk = false;
        results.push(`«${original.name}»: no se ha podido subir. Revisa la conexión.`);
      }
    }
    setUploading(false);
    setMsg({ ok: allOk, text: results.join(" ") });
    if (fileRef.current) fileRef.current.value = "";
    setTitle("");
    // La subida no es una acción del servidor: se pide la pantalla actualizada.
    router.refresh();
    settle();
  };

  const shown = filter ? materials.filter((m) => (filter === "sin" ? !m.topicId : m.topicId === filter)) : materials;
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <form className="card flex flex-col gap-3" onSubmit={upload} aria-label="Subir material">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Upload size={16} aria-hidden />Subir material</h2>
          <label className={fieldLabel}>Archivos (PDF, Word, texto o fotos)
            <input ref={fileRef} type="file" multiple className="input h-auto py-2" accept=".pdf,.docx,.txt,.md,.csv,image/*,application/pdf" />
          </label>
          <label className={fieldLabel}>Tema
            <select className="input" value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">Sin tema</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className={fieldLabel}>Título (opcional, si subes un solo archivo)<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></label>
          <button className="btn btn-primary self-start" disabled={uploading || !ready}>{uploading ? "Subiendo y leyendo…" : "Subir"}</button>
          <p className="text-xs text-muted">Máximo 4 MB por archivo (las fotos se reducen solas). El texto se extrae para que la IA lo use; las fotos y los PDF escaneados los lee la IA.</p>
          {msg && <p role={msg.ok ? "status" : "alert"} className={clsx("text-sm", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
        </form>
        <section className="card flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold">Pegar apuntes</h2>
          {!paste ? <button className="btn self-start" onClick={() => setPaste({ title: "", text: "" })}>Pegar texto</button> : (
            <form className="flex flex-col gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => addTextMaterialAction({ subjectId, topicId: topicId || null, title: paste.title, text: paste.text })); if (r?.ok) setPaste(null); }}>
              <label className={fieldLabel}>Título<input className="input" value={paste.title} onChange={(e) => setPaste({ ...paste, title: e.target.value })} /></label>
              <label className={fieldLabel}>Texto<textarea className="input h-40 py-2" value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} /></label>
              <p className="text-xs text-muted">Se guarda en el tema elegido arriba.</p>
              <div className="flex gap-2"><button className="btn btn-primary" disabled={busy || !ready}>Guardar apuntes</button><button type="button" className="btn" onClick={() => setPaste(null)}>Cancelar</button></div>
            </form>
          )}
        </section>
      </div>
      <section className="card flex flex-col gap-3" aria-labelledby="h-material">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="h-material" className="flex-1 text-[15px] font-semibold">Material ({materials.length})</h2>
          {topics.length > 0 && (
            <select className="input h-8 w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar por tema">
              <option value="">Todos los temas</option><option value="sin">Sin tema</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
        </div>
        {shown.length ? shown.map((m) => {
          const Icon = ICON[m.kind] ?? FileText;
          const st = STATUS[m.textStatus] ?? STATUS.error;
          return (
            <div key={m.id} className="flex flex-col gap-2 rounded-xl border border-line p-3" data-testid="material-row">
              <div className="flex items-start gap-2.5">
                <Icon size={20} className="mt-0.5 flex-none text-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.title}</p>
                  <p className="text-xs text-muted">{m.kind === "imagen" ? "Imagen" : m.kind === "pdf" ? `PDF${m.pages ? ` · ${m.pages} págs.` : ""}` : m.kind === "documento" ? "Word" : "Texto"} · {m.textChars.toLocaleString("es-ES")} caracteres</p>
                </div>
                <span className={clsx("flex-none rounded-full px-2 py-0.5 text-[11px] font-semibold", st[1])}>{st[0]}</span>
              </div>
              {m.error && <p className="text-xs text-red-700">{m.error}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <select className="input h-8 w-auto max-w-[220px]" value={m.topicId ?? ""} aria-label={`Tema de «${m.title}»`} disabled={busy}
                  onChange={(e) => run(() => updateMaterialAction(m.id, { topicId: e.target.value || null }))}>
                  <option value="">Sin tema</option>
                  {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {m.textStatus === "pendiente" && <button className="btn h-8" disabled={busy} onClick={() => run(() => readMaterialAction(m.id))}><Sparkles size={14} aria-hidden />Leer con IA</button>}
                {m.storagePath && <a className="btn h-8" href={`/api/materiales/${m.id}`} target="_blank" rel="noopener">Abrir</a>}
                <span className="flex-1" />
                <ConfirmButton small disabled={busy} confirm={`¿Eliminar «${m.title}»? No se puede deshacer.`} onConfirm={() => run(() => deleteMaterialAction(m.id))}>Eliminar</ConfirmButton>
              </div>
            </div>
          );
        }) : <p className="text-sm text-muted">{materials.length ? "No hay material en este tema." : "Sube tus apuntes, PDF, documentos o fotos de ejercicios para estudiar con la IA."}</p>}
      </section>
    </div>
  );
}
