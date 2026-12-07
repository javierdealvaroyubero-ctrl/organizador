import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/** Selección del material que se envía a la IA, con referencias (F1, F2…) para que cite de dónde sale cada cosa. */

export type Source = { ref: string; materialId: string; title: string; part: number; excerpt: string };
export type MaterialContext = { text: string; sources: Source[]; materialCount: number };

const { materials, materialChunks } = schema;

export async function materialContext(userId: string, opts: {
  subjectId: string; topicIds?: string[]; materialIds?: string[]; query?: string; maxChars?: number;
}): Promise<MaterialContext> {
  const maxChars = opts.maxChars ?? 60_000;
  const filters = [eq(materialChunks.userId, userId), eq(materials.subjectId, opts.subjectId), eq(materials.textStatus, "listo")];
  if (opts.materialIds?.length) filters.push(inArray(materials.id, opts.materialIds));
  else if (opts.topicIds?.length) filters.push(inArray(materials.topicId, opts.topicIds));
  const q = opts.query?.trim();
  // Cualquier palabra de la pregunta cuenta (O, no Y): las preguntas en lenguaje natural rara vez coinciden en todo.
  const rank = q ? sql<number>`ts_rank(${materialChunks.tsv}, replace(plainto_tsquery('spanish', ${q})::text, '&', '|')::tsquery)` : sql<number>`0`;
  const rows = await db.select({
    id: materialChunks.id, materialId: materials.id, title: materials.title, idx: materialChunks.idx, content: materialChunks.content, rank,
  }).from(materialChunks).innerJoin(materials, eq(materials.id, materialChunks.materialId))
    .where(and(...filters))
    .orderBy(...(q ? [sql`${rank} desc`, asc(materials.createdAt), asc(materialChunks.idx)] : [asc(materials.createdAt), asc(materialChunks.idx)]))
    .limit(400);
  const picked: typeof rows = [];
  let used = 0;
  for (const r of rows) {
    if (used + r.content.length > maxChars) { if (picked.length) continue; }
    picked.push(r);
    used += r.content.length;
    if (used >= maxChars) break;
  }
  // Se presentan en orden de lectura (material y posición) aunque se hayan elegido por relevancia.
  const order = new Map(rows.map((r, i) => [r.materialId, i]));
  picked.sort((a, b) => (a.materialId === b.materialId ? a.idx - b.idx : (order.get(a.materialId)! - order.get(b.materialId)!)));
  const sources: Source[] = picked.map((r, i) => ({ ref: `F${i + 1}`, materialId: r.materialId, title: r.title, part: r.idx + 1, excerpt: r.content.slice(0, 240) }));
  const text = picked.map((r, i) => `<fragmento id="F${i + 1}" material="${r.title.replace(/"/g, "'")}" parte="${r.idx + 1}">\n${r.content}\n</fragmento>`).join("\n");
  return { text: text ? `<material>\n${text}\n</material>` : "", sources, materialCount: new Set(picked.map((p) => p.materialId)).size };
}
