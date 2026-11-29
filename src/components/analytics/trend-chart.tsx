"use client";

import { useId, useMemo, useRef, useState } from "react";

/**
 * Single-series trend over time: 2px line with a faint area, hairline
 * gridlines, and a crosshair tooltip (pointer and keyboard). One measure per
 * chart: clicks and impressions get separate charts, never a second axis.
 * A table of the same values sits underneath for screen readers and copying.
 */
export function TrendChart({
  title,
  points,
  format = (n) => n.toLocaleString("en"),
}: {
  title: string;
  points: { date: string; value: number }[];
  format?: (n: number) => string;
}) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const W = 600;
  const H = 160;
  const pad = { top: 12, right: 8, bottom: 22, left: 8 };
  const max = Math.max(1, ...points.map((p) => p.value));
  const niceMax = useMemo(() => {
    const exp = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / exp) * exp;
  }, [max]);

  const x = (i: number) => pad.left + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (W - pad.left - pad.right));
  const y = (v: number) => pad.top + (1 - v / niceMax) * (H - pad.top - pad.bottom);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = points.length ? `${line} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : "";

  function locate(clientX: number) {
    const svg = svgRef.current;
    if (!svg || points.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const ratio = (clientX - rect.left) / rect.width;
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
  }

  const current = active !== null ? points[active] : null;
  const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <figure className="space-y-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {current ? `${shortDate(current.date)}: ${format(current.value)}` : `Peak ${format(max)}`}
        </span>
      </figcaption>
      {points.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No data for this period.</p>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-40 w-full touch-none overflow-visible outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          role="img"
          aria-label={`${title} over time. Use the arrow keys to read daily values.`}
          tabIndex={0}
          onPointerMove={(e) => locate(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1));
            if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? points.length) - 1));
            if (e.key === "Escape") setActive(null);
          }}
          onBlur={() => setActive(null)}
        >
          {[0.5, 1].map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={W - pad.right} y1={y(niceMax * t)} y2={y(niceMax * t)} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <text x={W - pad.right} y={y(niceMax * t) - 3} textAnchor="end" className="fill-muted-foreground text-[10px]">
                {format(niceMax * t)}
              </text>
            </g>
          ))}
          <line x1={pad.left} x2={W - pad.right} y1={y(0)} y2={y(0)} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={area} fill="var(--viz-series-1)" fillOpacity={0.12} />
          <path d={line} fill="none" stroke="var(--viz-series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <text x={pad.left} y={H - 6} className="fill-muted-foreground text-[10px]">
            {shortDate(points[0].date)}
          </text>
          <text x={W - pad.right} y={H - 6} textAnchor="end" className="fill-muted-foreground text-[10px]">
            {shortDate(points[points.length - 1].date)}
          </text>
          {current && active !== null && (
            <g>
              <line x1={x(active)} x2={x(active)} y1={pad.top} y2={y(0)} className="stroke-muted-foreground" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <circle cx={x(active)} cy={y(current.value)} r={4.5} fill="var(--viz-series-1)" className="stroke-card" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
        <table className="mt-2 w-full" aria-labelledby={id}>
          <caption id={id} className="sr-only">
            {title} by day
          </caption>
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="py-1 font-medium">Date</th>
              <th scope="col" className="py-1 text-right font-medium">{title}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date} className="border-t">
                <td className="py-1">{p.date}</td>
                <td className="py-1 text-right tabular-nums">{format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
