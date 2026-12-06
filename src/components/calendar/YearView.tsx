import Link from "next/link";
import clsx from "clsx";
import { addDays, MONTHS, parseISO, startOfWeek } from "@/lib/dates";

export type Marker = { id: string; title: string; date: string; endDate: string; kind: "examen" | "viaje" | "festivo" };
const DOT = { examen: "#EF4444", viaje: "#06B6D4", festivo: "#9CA3AF" } as const;
const NAME = { examen: "Examen", viaje: "Viaje", festivo: "Festivo" } as const;

/** Vista de año: de un vistazo, exámenes, viajes y festivos. Pulsar un día lo abre; pulsar el mes abre el mes. */
export function YearView({ year, today, markers, dayHref, monthHref }: {
  year: number; today: string; markers: Marker[]; dayHref: (d: string) => string; monthHref: (d: string) => string;
}) {
  const on = (d: string) => markers.filter((m) => m.date <= d && m.endDate >= d);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-4 text-[12.5px] text-muted">
        {(Object.keys(DOT) as (keyof typeof DOT)[]).map((k) => <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: DOT[k] }} />{NAME[k]}</span>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {MONTHS.map((name, mi) => {
          const first = `${year}-${String(mi + 1).padStart(2, "0")}-01`;
          const start = startOfWeek(first);
          const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
          const items = markers.filter((m) => m.date.slice(0, 7) <= first.slice(0, 7) && m.endDate.slice(0, 7) >= first.slice(0, 7));
          return (
            <section key={name} className="card p-3" aria-label={name}>
              <Link href={monthHref(first)} className="mb-1.5 block text-[14px] font-semibold capitalize hover:text-indigo-700">{name}</Link>
              <div className="grid grid-cols-7 gap-y-0.5 text-center text-[11.5px]">
                {["L", "M", "X", "J", "V", "S", "D"].map((d) => <span key={d} className="text-[10.5px] font-semibold text-[#9a9da8]">{d}</span>)}
                {cells.map((d) => {
                  if (d.slice(0, 7) !== first.slice(0, 7)) return <span key={d} />;
                  const ms = on(d);
                  return (
                    <Link key={d} href={dayHref(d)} title={ms.map((m) => `${NAME[m.kind]}: ${m.title}`).join("\n") || undefined}
                      aria-label={`${parseISO(d).getUTCDate()} de ${name}${ms.length ? ": " + ms.map((m) => `${NAME[m.kind]} ${m.title}`).join(", ") : ""}`}
                      className={clsx("relative mx-auto flex size-7 items-center justify-center rounded-full hover:bg-[#f0f0f5]", d === today && "bg-brand font-semibold text-white hover:bg-brand-dark")}
                      style={ms.length && d !== today ? { background: DOT[ms[0].kind] + "33", fontWeight: 600 } : undefined}>
                      {parseISO(d).getUTCDate()}
                      {ms.length > 0 && <span className="absolute bottom-0.5 size-1 rounded-full" style={{ background: DOT[ms[0].kind] }} aria-hidden />}
                    </Link>
                  );
                })}
              </div>
              {items.length > 0 && (
                <ul className="mt-2 flex flex-col gap-0.5 border-t border-line pt-1.5 text-[11.5px]">
                  {items.slice(0, 4).map((m) => <li key={m.id} className="flex items-center gap-1.5 truncate"><span className="size-1.5 flex-none rounded-full" style={{ background: DOT[m.kind] }} />{Number(m.date.slice(8))}{m.endDate !== m.date ? `–${Number(m.endDate.slice(8))}` : ""} · {m.title}</li>)}
                  {items.length > 4 && <li className="text-muted">+{items.length - 4} más</li>}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
