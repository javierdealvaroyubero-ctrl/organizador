"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, MoreHorizontal, Sparkles } from "lucide-react";
import clsx from "clsx";
import { NAV, MOBILE_MAIN } from "./nav";
import { AssistantDrawer } from "./assistant/AssistantDrawer";
import { useSettle } from "./useSettle";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [aiOpen, setAiOpen] = useState(false);
  const closeAi = useCallback(() => setAiOpen(false), []);
  // Tras cada clic se fuerzan un par de renderizados: con React 19.1 una navegación o una actualización del servidor
  // a veces se quedaba en espera hasta la siguiente interacción (ver useSettle). Quitar al actualizar Next/React.
  const settle = useSettle();
  useEffect(() => {
    const onClick = () => settle();
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [settle]);
  const [moreOpen, setMoreOpen] = useState(false);
  const more = NAV.filter((n) => !MOBILE_MAIN.includes(n.href));
  const moreActive = more.some((n) => isActive(pathname, n.href));
  if (pathname === "/login") return <>{children}</>; // la pantalla de entrada va sin menú

  return (
    <div className="flex h-dvh overflow-hidden">
      <nav aria-label="Navegación principal" className="hidden w-60 flex-none flex-col gap-1 border-r border-line bg-[#fbfbfa] px-3 py-5 md:flex">
        <div className="flex items-center gap-2.5 px-2.5 pb-5">
          <span className="flex size-8 items-center justify-center rounded-[9px] bg-brand text-white"><CalendarDays size={18} aria-hidden /></span>
          <span className="text-base font-bold tracking-tight">Organizador</span>
        </div>
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isActive(pathname, href) ? "page" : undefined}
            className={clsx("flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm font-medium",
              isActive(pathname, href) ? "bg-[#e9ebff] text-indigo-800" : "text-[#3f4350] hover:bg-[#ededf1]")}>
            <Icon size={19} aria-hidden />{label}
          </Link>
        ))}
      </nav>

      <main className="flex min-w-0 flex-1 flex-col overflow-auto pb-16 md:pb-0">{children}</main>

      {pathname !== "/asistente" && (
        <button onClick={() => setAiOpen(true)} aria-label="Abrir asistente"
          className="fixed right-4 bottom-20 z-30 flex size-12 items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-white shadow-xl hover:bg-[#2a2d36] md:right-6 md:bottom-6 md:h-13 md:w-auto md:px-5">
          <Sparkles size={20} className="text-indigo-300" aria-hidden /><span className="hidden md:inline">Asistente</span>
        </button>
      )}

      {aiOpen && <AssistantDrawer onClose={closeAi} />}

      <nav aria-label="Navegación" className="fixed inset-x-0 bottom-0 z-35 flex h-16 border-t border-line bg-white md:hidden">
        {NAV.filter((n) => MOBILE_MAIN.includes(n.href)).map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={clsx("flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", isActive(pathname, href) ? "text-indigo-700" : "text-muted")}>
            <Icon size={21} aria-hidden />{label}
          </Link>
        ))}
        <button onClick={() => setMoreOpen(true)} className={clsx("flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", moreActive ? "text-indigo-700" : "text-muted")}>
          <MoreHorizontal size={21} aria-hidden />Más
        </button>
      </nav>

      {moreOpen && (
        <>
          <button aria-label="Cerrar" onClick={() => setMoreOpen(false)} className="fixed inset-0 z-40 bg-black/25" />
          <div role="dialog" aria-label="Más apartados" className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl bg-white p-3 pb-6 shadow-2xl">
            {more.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} onClick={() => setMoreOpen(false)} className="flex h-12 items-center gap-3 rounded-[10px] px-3 text-[15px] font-medium hover:bg-[#ededf1]">
                <Icon size={19} aria-hidden />{label}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
