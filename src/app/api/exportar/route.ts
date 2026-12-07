import { NextResponse } from "next/server";
import { getUserId } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { exportUserData } from "@/server/export";

export const dynamic = "force-dynamic";

/** Descarga de todos los datos (copia de seguridad). Solo de la cuenta con la sesión iniciada. */
export async function GET() {
  const userId = await getUserId();
  const data = await exportUserData(userId);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="organizador-copia-${todayISO()}.json"`,
      "cache-control": "no-store",
    },
  });
}
