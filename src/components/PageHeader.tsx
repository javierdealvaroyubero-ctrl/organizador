export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-[220px] flex-1">
        {subtitle && <div className="text-[13.5px] text-muted">{subtitle}</div>}
        <h1 className="mt-1 text-[26px] font-bold tracking-tight">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function Page({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`flex w-full flex-col gap-5 px-4 py-6 md:px-7 ${wide ? "" : "max-w-6xl"}`}>{children}</div>;
}

export function ComingSoon({ phase, children }: { phase: number; children: React.ReactNode }) {
  return (
    <div className="card flex flex-col gap-2 border-dashed">
      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Fase {phase}</span>
      <div className="text-sm leading-relaxed text-muted">{children}</div>
    </div>
  );
}
