import "server-only";
import type { AiConn } from "../ai/client";
import { generateText } from "../ai/client";

/** Lectura del texto de los materiales. Las fotos y los PDF escaneados necesitan la IA (se leen cuando está activada). */

export type MaterialKind = "pdf" | "documento" | "texto" | "imagen";
export const ACCEPTED: Record<string, MaterialKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "documento",
  "text/plain": "texto", "text/markdown": "texto", "text/csv": "texto",
  "image/jpeg": "imagen", "image/png": "imagen", "image/webp": "imagen", "image/gif": "imagen",
};
export const MAX_BYTES = 4 * 1024 * 1024;

export function kindOf(mime: string, name: string): { kind: MaterialKind; mime: string } | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const byExt: Record<string, string> = { pdf: "application/pdf", docx: ACCEPTED_DOCX(), txt: "text/plain", md: "text/markdown", csv: "text/csv", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
  const m = ACCEPTED[mime] ? mime : byExt[ext];
  return m && ACCEPTED[m] ? { kind: ACCEPTED[m], mime: m } : null;
}
function ACCEPTED_DOCX() { return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; }

export type Extracted = { status: "listo" | "pendiente" | "sin_texto" | "error"; text: string; pages: number | null; error?: string };

export async function extractText(bytes: Uint8Array, kind: MaterialKind): Promise<Extracted> {
  try {
    if (kind === "texto") {
      const text = new TextDecoder("utf-8").decode(bytes).trim();
      return { status: text ? "listo" : "sin_texto", text, pages: null };
    }
    if (kind === "documento") {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      const text = value.trim();
      return { status: text ? "listo" : "sin_texto", text, pages: null };
    }
    if (kind === "pdf") {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { totalPages, text } = await pdfText(pdf, { mergePages: false });
      const pages = (text as string[]).map((t, i) => `[Página ${i + 1}]\n${t.trim()}`);
      const joined = pages.join("\n\n").trim();
      // Un PDF escaneado (solo imágenes) apenas tiene texto: lo leerá la IA.
      const real = (text as string[]).join("").replace(/\s/g, "").length;
      return real < 40 * Math.max(1, Math.min(totalPages, 3)) ? { status: "pendiente", text: "", pages: totalPages } : { status: "listo", text: joined, pages: totalPages };
    }
    return { status: "pendiente", text: "", pages: null }; // imagen
  } catch (e) {
    console.error("Extracción de texto:", e);
    return { status: "error", text: "", pages: null, error: "No se ha podido leer el archivo. ¿Está dañado o protegido con contraseña?" };
  }
}

/** Transcribe con la IA una foto de apuntes o ejercicios, o un PDF escaneado. */
export async function readWithAI(conn: AiConn, bytes: Uint8Array, mime: string): Promise<string> {
  const data = Buffer.from(bytes).toString("base64");
  const block = mime === "application/pdf"
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data } };
  return generateText(conn, {
    system: "Transcribes material de estudio (apuntes, fotos de ejercicios, documentos escaneados) para que luego se pueda estudiar con él.",
    content: [block, { type: "text", text: "Transcribe fielmente todo el texto de este material, en su idioma original, conservando títulos, listas, fórmulas (en notación de texto, p. ej. x^2) y la numeración de los ejercicios. Si hay dibujos, tablas o diagramas, descríbelos brevemente entre corchetes. No añadas explicaciones ni contenido que no aparezca." }],
    maxTokens: 16000,
  });
}

/** Divide el texto en fragmentos de ~1.500 caracteres respetando párrafos (para buscar y citar). */
export function chunkText(text: string, size = 1500): string[] {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  let page = "";
  for (const p of paras) {
    const m = p.match(/^\[Página \d+\]/);
    if (m) page = m[0];
    const pieces = p.length > size ? p.match(new RegExp(`[\\s\\S]{1,${size}}(?=\\s|$)`, "g")) ?? [p] : [p];
    for (const piece of pieces) {
      if (cur && cur.length + piece.length + 2 > size) {
        out.push(cur);
        cur = page && !piece.startsWith("[Página") ? `${page} (cont.)\n${piece}` : piece;
      } else cur = cur ? `${cur}\n\n${piece}` : piece;
    }
  }
  if (cur) out.push(cur);
  return out;
}
