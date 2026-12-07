import { getUserId } from "@/lib/data";
import { materialFile } from "@/server/study/service";

/** Descarga o vista del archivo original de un material (solo de la persona usuaria). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  const { id } = await params;
  try {
    const f = await materialFile(userId, id);
    return new Response(Buffer.from(f.bytes), {
      headers: {
        "Content-Type": f.mime, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.title)}`,
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    return new Response("No encontrado", { status: 404 });
  }
}
