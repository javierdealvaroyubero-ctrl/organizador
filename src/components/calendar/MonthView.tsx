import Link from "next/link";
import clsx from "clsx";
import { addDays, DOW_SHORT, formatMinutes, parseISO, startOfWeek } from "@/lib/dates";
import { colorFor } from "@/lib/colors";
import { ink, tint } from "@/lib/defaults";
import type { AllDayItem, Cat, Occurrence, Subj } from "./types";

/** Vista de mes: cada día con sus días completos y las primeras actividades; pulsar abre el día. */
export function MonthView({ month, today, occurrences, allDay, categories, subjects, dayHref }: {
  month: string; today: string; occurrences: Occurrence[]; allDay: AllDayItem[]; categories: Cat[]; subjects: Subj[]; dayHref: (d: string) => string;
}) {
  const first = month.slice(0, 7) + "-01";
  const start = startOfWeek(first);
  const nextMonth = (() => { const d = parseISO(first); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
  const weeks = Math.ceil(((parseISO(nextMonth).getTime() - parseISO(start).getTime()) / 86400000) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const catColor = (id: string) => categories.find((c) => c.id === id)?.color ?? "#64748B";
  const examCat = categories.find((c) => c.key === "examen")?.id;

  return (
    <div className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-white" data-testid="month-grid">
      <div className="grid grid-cols-7 border-b border-line">
        {DOW_SHORT.map((d) => <div key={d} className="py-2 text-center text-[11.5px] font-semibold uppercase tracking-wide text-[#6b6f7b]">{d}</div>)}
      </div>
      <div className="grid flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${weeks}, minmax(92px, 1fr))` }}>
        {days.map((d) => {
          const inMonth = d.slice(0, 7) === first.slice(0, 7);
          const items = occurrences.filter((o) => o.date === d && !o.cancelled);
          const alls = allDay.filter((a) => a.date <= d && a.endDate >= d);
          const max = Math.max(0, 3 - alls.length);
          return (
            <Link key={d} href={dayHref(d)} data-testid={`month-day-${d}`} aria-label={`${parseISO(d).getUTCDate()}: ${items.length} actividades${alls.length ? ", " + alls.map((a) => a.title).join(", ") : ""}`}
              className={clsx("flex min-w-0 flex-col gap-0.5 border-t border-l border-[#f0f0f3] p-1 hover:bg-[#f7f7fa]", !inMonth && "bg-[#fafafb] text-[#a0a3ad]")}>
              <span className={clsx("flex size-6 items-center justify-center self-end rounded-full text-[12.5px] font-semibold", d === today && "bg-brand text-white")}>{parseISO(d).getUTCDate()}</span>
              {alls.map((a) => (
                <span key={a.id} className="truncate rounded px-1 text-[11px] font-semibold" style={{ background: tint(catColor(a.categoryId)), color: ink(catColor(a.categoryId)) }}>{a.title}</span>
              ))}
              {items.slice(0, max).map((o) => {
                const c = colorFor(o, categories, subjects);
                return (
                  <span key={o.key} className={clsx("flex min-w-0 items-center gap-1 text-[11px]", o.categoryId === examCat && "font-bold text-red-700", o.done && "line-through opacity-60")}>
                    <span className="size-1.5 flex-none rounded-full" style={{ background: c }} aria-hidden />
                    <span className="hidden flex-none text-[#6b6f7b] sm:inline">{formatMinutes(o.startMin)}</span>
                    <span className="truncate">{o.title}</span>
                  </span>
                );
              })}
              {items.length > max && <span className="text-[11px] text-[#6b6f7b]">+{items.length - max} más</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
