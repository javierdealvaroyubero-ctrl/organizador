import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getUserId } from "@/lib/data";
import { addMaterial } from "@/server/study/service";

export const maxDuration = 300;

/** Subida de material de estudio (formulario con archivo). El texto se extrae en el servidor. */
export async function POST(req: Request) {
  const userId = await getUserId();
  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ ok: false, error: "No se ha recibido el archivo. Si pesa más de 4 MB, redúcelo." }, { status: 400 }); }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "Elige un archivo." }, { status: 400 });
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" ? v : ""; };
  try {
    const r = await addMaterial(userId, {
      subjectId: str("subjectId"), topicId: str("topicId") || null, title: str("title"),
      fileName: file.name, mimeType: file.type, bytes: new Uint8Array(await file.arrayBuffer()),
    });
    if (r.ok) revalidatePath("/", "layout");
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: false, error: "No se ha podido guardar el material. Inténtalo de nuevo." }, { status: 500 });
  }
}
