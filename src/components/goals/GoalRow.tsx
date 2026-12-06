"use client";

import clsx from "clsx";
import { progressText } from "@/lib/goals";
import type { CalResult } from "@/server/calendar";
import { setGoalDoneAction } from "@/app/goal-actions";
import { CheckBox } from "../Tasks";
import type { GoalItem } from "./types";

export function ProgressBar({ pct, achieved, thin }: { pct: number; achieved?: boolean; thin?: boolean }) {
  return (
    <div className={clsx("overflow-hidden rounded-full bg-[#eeeef2]", thin ? "h-1.5" : "h-2")} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={clsx("h-full rounded-full transition-all", achieved ? "bg-emerald-500" : "bg-brand")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Un objetivo en una lista: casilla de cumplido, título, barra de progreso y de dónde sale el número. */
export function GoalRow({ g, run, onOpen, context }: {
  g: GoalItem; run: (fn: () => Promise<CalResult>) => Promise<CalResult | null>; onOpen?: () => void; context?: string;
}) {
  const byData = g.progress.achieved && !g.done;
  return (
    <div className="flex items-start gap-2.5" data-testid="goal-row">
      <div className="pt-0.5">
        <CheckBox checked={g.done || g.progress.achieved}
          label={byData ? `«${g.title}» ya está cumplido con tus datos` : g.done ? `Marcar «${g.title}» como pendiente` : `Marcar «${g.title}» como cumplido`}
          onClick={() => { if (!byData) run(() => setGoalDoneAction(g.id, !g.done)); }} />
      </div>
      <button type="button" className="flex min-w-0 flex-1 flex-col gap-1 text-left" onClick={onOpen} disabled={!onOpen}>
        <span className="flex items-baseline gap-2">
          <span className={clsx("min-w-0 flex-1 truncate text-sm font-medium", g.progress.achieved && "text-muted")}>{g.title}</span>
          <span className="flex-none text-xs font-semibold tabular-nums text-[#3b3e47]">{g.progress.pct} %</span>
        </span>
        <ProgressBar pct={g.progress.pct} achieved={g.progress.achieved} thin />
        <span className="text-xs text-muted">{progressText(g, g.progress)}{context ? ` · ${context}` : ""}{g.priority === "alta" ? " · Prioridad alta" : ""}</span>
      </button>
    </div>
  );
}
