"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { OccurrenceRow } from "./calendar/DaySummary";
import { Toast } from "./calendar/Toast";
import { useCalendarMutation } from "./calendar/useCalendarMutation";
import type { Cat, Occurrence, Subj } from "./calendar/types";

/** Actividades de hoy en Inicio: se completan aquí y se actualizan en el calendario (es el mismo dato). */
export function TodayActivities({ occurrences, categories, subjects }: { occurrences: Occurrence[]; categories: Cat[]; subjects: Subj[] }) {
  const { run, undo, toast, setToast, busy } = useCalendarMutation();
  const router = useRouter();
  const closeToast = useCallback(() => setToast(null), [setToast]);
  if (!occurrences.length) return <p className="text-sm text-muted">No tienes nada programado hoy.</p>;
  return (
    <>
      <div className="flex flex-col gap-2.5">
        {occurrences.map((o) => (
          <OccurrenceRow key={o.key} o={o} categories={categories} subjects={subjects} run={run} onOpen={() => router.push(`/calendario?vista=dia&fecha=${o.date}`)} />
        ))}
      </div>
      <Toast toast={toast} onClose={closeToast} onUndo={undo} busy={busy} />
    </>
  );
}
