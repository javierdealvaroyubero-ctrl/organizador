import type { Occurrence } from "./occurrences";

type Cat = { id: string; color: string };
type Subj = { id: string; color: string };

/** Las clases usan el color de su asignatura; el resto, el de su categoría. */
export function colorFor(o: Pick<Occurrence, "categoryId" | "subjectId" | "locked">, cats: Cat[], subjects: Subj[]): string {
  if (o.locked && o.subjectId) {
    const s = subjects.find((x) => x.id === o.subjectId);
    if (s) return s.color;
  }
  return cats.find((c) => c.id === o.categoryId)?.color ?? "#64748B";
}
