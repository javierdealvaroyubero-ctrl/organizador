"use client";

import { useState } from "react";

/**
 * Gráficas sencillas en SVG (una serie, un eje): línea para la evolución y barras para cantidades por periodo.
 * Líneas finas, marcas de 8 px, cuadrícula discreta, aviso al pasar el ratón o tocar, y tabla con los datos.
 */

type Point = { label: string; value: number; detail?: string };
const W = 320, H = 150, PAD = { l: 34, r: 10, t: 12, b: 24 };
const INK = "#6b6e78", GRID = "#ececf1", BRAND = "#4f46e5";

function ticks(min: number, max: number): number[] {
  if (min === max) return [min];
  const step = niceStep((max - min) / 3);
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
function niceStep(raw: number) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
const nf = (v: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(v);

function Table({ points, unit, name }: { points: Point[]; unit: string; name: string }) {
  return (
    <details className="text-xs text-muted">
      <summary className="cursor-pointer">Ver los datos</summary>
      <table className="mt-1 w-full text-left">
        <thead><tr><th className="py-0.5 font-medium">Fecha</th><th className="py-0.5 font-medium">{name}</th></tr></thead>
        <tbody>{points.map((p, i) => <tr key={i}><td className="py-0.5">{p.label}</td><td className="py-0.5">{nf(p.value)} {unit}{p.detail ? ` (${p.detail})` : ""}</td></tr>)}</tbody>
      </table>
    </details>
  );
}

export function LineChart({ points, unit, name, target }: { points: Point[]; unit: string; name: string; target?: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) return null;
  const vals = points.map((p) => p.value).concat(target != null ? [target] : []);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min = min * 0.9; max = max * 1.1 || 1; }
  const pad = (max - min) * 0.1;
  min = Math.max(0, min - pad); max += pad;
  const x = (i: number) => PAD.l + (points.length === 1 ? (W - PAD.l - PAD.r) / 2 : (i * (W - PAD.l - PAD.r)) / (points.length - 1));
  const y = (v: number) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);
  const last = points[points.length - 1];
  const h = hover != null ? points[hover] : null;
  return (
    <figure className="flex w-full max-w-xl flex-col gap-1">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${name}: de ${nf(points[0].value)} a ${nf(last.value)} ${unit} en ${points.length} registros`}
          onMouseLeave={() => setHover(null)}>
          {ticks(min, max).map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD.l - 5} y={y(t) + 3} textAnchor="end" fontSize={9} fill={INK}>{nf(t)}</text>
            </g>
          ))}
          {target != null && (
            <g>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(target)} y2={y(target)} stroke="#0f766e" strokeWidth={1.5} strokeDasharray="4 3" />
              <text x={W - PAD.r} y={y(target) - 3} textAnchor="end" fontSize={9} fill="#0f766e">Objetivo {nf(target)}</text>
            </g>
          )}
          <text x={PAD.l} y={H - 6} fontSize={9} fill={INK}>{points[0].label}</text>
          {points.length > 1 && <text x={W - PAD.r} y={H - 6} textAnchor="end" fontSize={9} fill={INK}>{last.label}</text>}
          {points.length > 1 && <polyline fill="none" stroke={BRAND} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="#c7c8d1" strokeWidth={1} />}
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(p.value)} r={hover === i ? 5 : 4} fill={BRAND} stroke="#fff" strokeWidth={2} />
              {/* zona táctil más grande que el punto */}
              <rect x={x(i) - Math.max(8, (W - PAD.l - PAD.r) / Math.max(1, points.length - 1) / 2)} y={PAD.t} width={Math.max(16, (W - PAD.l - PAD.r) / Math.max(1, points.length - 1))} height={H - PAD.t - PAD.b}
                fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
            </g>
          ))}
        </svg>
        {h && (
          <div className="pointer-events-none absolute top-0 rounded-lg bg-[#1f2029] px-2 py-1 text-[11px] text-white shadow" style={{ left: `${(x(hover!) / W) * 100}%`, transform: `translateX(${hover! > points.length / 2 ? "-100%" : "0"})` }}>
            <b>{nf(h.value)} {unit}</b> · {h.label}{h.detail ? <><br />{h.detail}</> : null}
          </div>
        )}
      </div>
      <Table points={points} unit={unit} name={name} />
    </figure>
  );
}

export function BarChart({ points, unit, name, integer = false }: { points: Point[]; unit: string; name: string; integer?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) return null;
  const max = Math.max(1, ...points.map((p) => p.value));
  // Para contar cosas (tareas, sesiones) no tiene sentido una marca en 0,5.
  const tks = integer ? ticks(0, max).filter(Number.isInteger) : ticks(0, max);
  const top = Math.max(max, tks[tks.length - 1]);
  const bw = (W - PAD.l - PAD.r) / points.length;
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const h = hover != null ? points[hover] : null;
  return (
    <figure className="flex w-full max-w-xl flex-col gap-1">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${name} por semana; máximo ${nf(max)} ${unit}`} onMouseLeave={() => setHover(null)}>
          {tks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD.l - 5} y={y(t) + 3} textAnchor="end" fontSize={9} fill={INK}>{nf(t)}</text>
            </g>
          ))}
          {points.map((p, i) => {
            const bx = PAD.l + i * bw + 1, w = Math.max(2, bw - 2), by = y(p.value), bh = H - PAD.b - by;
            const r = Math.min(4, w / 2, bh);
            return (
              <g key={i} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
                {p.value > 0 && <path d={`M${bx},${H - PAD.b} V${by + r} Q${bx},${by} ${bx + r},${by} H${bx + w - r} Q${bx + w},${by} ${bx + w},${by + r} V${H - PAD.b} Z`} fill={hover === i ? "#3730a3" : BRAND} />}
                <rect x={PAD.l + i * bw} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} fill="transparent" />
              </g>
            );
          })}
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#d4d5dc" strokeWidth={1} />
          <text x={PAD.l} y={H - 6} fontSize={9} fill={INK}>{points[0].label}</text>
          <text x={W - PAD.r} y={H - 6} textAnchor="end" fontSize={9} fill={INK}>{points[points.length - 1].label}</text>
        </svg>
        {h && (
          <div className="pointer-events-none absolute top-0 rounded-lg bg-[#1f2029] px-2 py-1 text-[11px] text-white shadow" style={{ left: `${((PAD.l + hover! * bw) / W) * 100}%`, transform: `translateX(${hover! > points.length / 2 ? "-100%" : "0"})` }}>
            <b>{nf(h.value)} {unit}</b> · {h.label}{h.detail ? <><br />{h.detail}</> : null}
          </div>
        )}
      </div>
      <Table points={points} unit={unit} name={name} />
    </figure>
  );
}
