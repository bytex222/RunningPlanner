"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { ElevationSample, LngLat, Units } from "@/types/route";
import { elevationStats, gradeAt } from "@/lib/elevation";
import { METRES_PER_UNIT } from "@/lib/geo";

export interface ElevationProfileProps {
  samples: ElevationSample[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  units: Units;
  onHover: (h: { position: LngLat; label: string } | null) => void;
  /** Esc while the profile has focus. */
  onClose?: () => void;
  /** Bump to move keyboard focus into the profile (the "e" shortcut). */
  focusNonce?: number;
}

const SVG_H = 270;
const ML = 43;
const MR = 17;
const MT = 30;
const PH = 220;
const FT_PER_M = 3.28084;
const BLUE = "#4683b4";

const UP_PATH = "M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z";
const DOWN_PATH = "M16 18l2.29-2.29-4.88-4.88-4 4L2 7.41 3.41 6l6 6 4-4 6.3 6.29L22 12v6z";

const HALO = {
  stroke: "#ebebeb",
  strokeWidth: 2,
  strokeOpacity: 0.9,
  paintOrder: "stroke",
} as const;

/** Monotone cubic (Fritsch–Carlson) interpolation rendered as cubic Béziers. */
function monotonePath(xs: number[], ys: number[]): string {
  const n = xs.length;
  if (n === 0) return "";
  if (n === 1) return `M${xs[0]},${ys[0]}`;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1] - xs[i];
    d.push(dx !== 0 ? (ys[i + 1] - ys[i]) / dx : 0);
  }
  const m: number[] = new Array(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  let p = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    p += `C${xs[i] + h},${ys[i] + m[i] * h},${xs[i + 1] - h},${ys[i + 1] - m[i + 1] * h},${xs[i + 1]},${ys[i + 1]}`;
  }
  return p;
}

/** Round to avoid float noise in tick values (e.g. 0.30000000000000004). */
function clean(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="currentColor"
      aria-hidden="true"
      style={{ fontSize: 14, verticalAlign: "text-bottom", marginBottom: -1 }}
    >
      <path d={path} />
    </svg>
  );
}

const numStyle: CSSProperties = {
  display: "inline-block",
  borderBottom: "1px dotted #000",
  lineHeight: "0.95em",
};

export default function ElevationProfile(p: ElevationProfileProps) {
  const { samples, loading, error, onRetry, units, onHover, onClose, focusNonce } = p;
  const asideRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = asideRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (focusNonce) asideRef.current?.focus();
  }, [focusNonce]);

  const unitM = METRES_PER_UNIT[units];
  const ft = units === "mi";
  const eFactor = ft ? FT_PER_M : 1;
  const eu = ft ? "ft" : "m";
  const yStep = ft ? 50 : 10;
  const yMajor = ft ? 250 : 50;
  const PW = Math.max(0, width - ML - MR);
  const hasData = samples.length >= 2;

  const chart = useMemo(() => {
    if (!hasData || PW <= 0) return null;
    const total = samples[samples.length - 1].distance / unitM;
    const xDen = total > 0 ? total : 1;
    const elevs = samples.map((s) => s.elevation * eFactor);
    let min = Infinity;
    let max = -Infinity;
    for (const e of elevs) {
      if (e < min) min = e;
      if (e > max) max = e;
    }
    const y0 = Math.floor(min / yStep) * yStep - yStep;
    const y1 = Math.ceil(max / yStep) * yStep + yStep;
    const x = (v: number) => (v / xDen) * PW;
    const y = (v: number) => PH - ((v - y0) / (y1 - y0)) * PH;

    const xs = samples.map((s) => x(s.distance / unitM));
    const ys = elevs.map(y);
    const line = monotonePath(xs, ys);
    const area = `${line}L${xs[xs.length - 1]},${PH}L${xs[0]},${PH}Z`;

    const yTicks: { v: number; py: number; major: boolean }[] = [];
    for (let k = 0; y0 + k * yStep <= y1; k++) {
      const v = y0 + k * yStep;
      yTicks.push({ v, py: y(v), major: v % yMajor === 0 });
    }

    const xStep = total > 60 ? 10 : total < 6 ? 0.5 : 2;
    const xTicks: { v: number; px: number; major: boolean }[] = [];
    for (let k = 0; k * xStep <= total + 1e-9; k++) {
      const v = clean(k * xStep);
      xTicks.push({ v, px: x(v), major: Math.abs(v % 10) < 1e-9 });
    }

    return { total, xDen, xs, ys, line, area, yTicks, xTicks };
  }, [hasData, PW, samples, unitM, eFactor, yStep, yMajor]);

  const stats = useMemo(() => elevationStats(samples), [samples]);

  const activeIdx =
    chart && hoverIdx !== null && hoverIdx < samples.length ? hoverIdx : null;

  let gradeShown = 0;
  if (activeIdx !== null) {
    gradeShown = gradeAt(samples, activeIdx);
  } else if (hasData) {
    const first = samples[0];
    const last = samples[samples.length - 1];
    gradeShown = last.distance > 0 ? ((last.elevation - first.elevation) / last.distance) * 100 : 0;
  }
  const gradeRounded = Math.round(gradeShown) || 0;

  const handleMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!chart || loading || error) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.min(PW, Math.max(0, e.clientX - rect.left - ML));
    const target = (px / PW) * chart.xDen * unitM;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dd = Math.abs(samples[i].distance - target);
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    }
    select(best);
  };

  const select = (idx: number) => {
    if (idx === hoverIdx) return;
    setHoverIdx(idx);
    const s = samples[idx];
    const dist = s.distance / unitM;
    const elev = s.elevation * eFactor;
    const grade = gradeAt(samples, idx);
    onHover({
      position: s.position,
      label: `${dist.toFixed(1)}${units} ${Math.round(elev)}${eu} ${Math.round(grade) || 0}% grade`,
    });
  };

  // Keyboard cursor: ←/→ step (Shift = 10 steps), Home/End jump, Esc hides the profile.
  const handleKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      handleLeave();
      onClose?.();
      return;
    }
    if (!chart || loading || error) return;
    const last = samples.length - 1;
    const cur = activeIdx;
    const step = e.shiftKey ? 10 : 1;
    let next: number;
    switch (e.key) {
      case "ArrowLeft":
        next = cur === null ? last : Math.max(0, cur - step);
        break;
      case "ArrowRight":
        next = cur === null ? 0 : Math.min(last, cur + step);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    select(next);
  };

  const handleLeave = () => {
    if (hoverIdx !== null) {
      setHoverIdx(null);
      onHover(null);
    }
  };

  const cx = width / 2 - ML;
  const cy = PH / 2;
  const msgStyle = { fontSize: 11 } as const;

  let content: ReactNode = null;
  if (loading) {
    content = (
      <text x={cx} y={cy} textAnchor="middle" fill="#2196f3" style={msgStyle}>
        Loading elevation…
      </text>
    );
  } else if (error) {
    content = (
      <text x={cx} y={cy} textAnchor="middle" fill="#000" style={msgStyle}>
        Elevation unavailable.{" "}
        <tspan
          fill="#2196f3"
          className="cursor-pointer hover:underline"
          style={{ pointerEvents: "auto" }}
          role="button"
          onClick={onRetry}
        >
          Retry
        </tspan>
      </text>
    );
  } else if (!hasData) {
    content = (
      <text x={cx} y={cy} textAnchor="middle" fill="#666" style={msgStyle}>
        Add points to the map to see an elevation profile
      </text>
    );
  } else if (chart) {
    const hx = activeIdx !== null ? chart.xs[activeIdx] : 0;
    const hy = activeIdx !== null ? chart.ys[activeIdx] : 0;
    content = (
      <>
        <path d={chart.area} fill={BLUE} fillOpacity={0.3} stroke="none" />
        <path d={chart.line} fill="none" stroke={BLUE} strokeWidth={1.5} />

        {/* y axis */}
        <g>
          <line x1={0} y1={0} x2={0} y2={PH} stroke="#000" strokeWidth={1} shapeRendering="crispEdges" />
          {chart.yTicks.map((t) => (
            <g key={`y${t.v}`}>
              <line
                x1={-4}
                x2={0}
                y1={t.py}
                y2={t.py}
                stroke={t.major ? "#000" : "#666"}
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              <text
                x={-6}
                y={t.py}
                textAnchor="end"
                dominantBaseline="middle"
                fill={t.major ? "#000" : "#666"}
                fontWeight={t.major ? "bold" : "normal"}
                style={{ fontSize: 10 }}
              >
                {t.v}
              </text>
            </g>
          ))}
        </g>

        {/* x axis */}
        <g>
          <line x1={0} y1={PH} x2={PW} y2={PH} stroke="#000" strokeWidth={1} shapeRendering="crispEdges" />
          {chart.xTicks.map((t) => (
            <g key={`x${t.v}`}>
              <line
                x1={t.px}
                x2={t.px}
                y1={PH}
                y2={PH + 4}
                stroke={t.major ? "#000" : "#666"}
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              <text
                x={t.px}
                y={PH + 12}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={t.major ? "#000" : "#666"}
                fontWeight={t.major ? "bold" : "normal"}
                style={{ fontSize: 10 }}
              >
                {t.v}
              </text>
            </g>
          ))}
        </g>

        <text x={-33} y={-10} fill="#000" style={{ fontSize: 10 }}>
          Ele ({eu})
        </text>

        {activeIdx !== null && (
          <g>
            <line x1={hx} x2={hx} y1={0} y2={PH} stroke="#000" strokeWidth={1} />
            <text x={hx + 3} y={-6} fill="#000" fontWeight="bold" style={{ fontSize: 11, ...HALO }}>
              {(samples[activeIdx].distance / unitM).toFixed(1)} {units}
            </text>
            <circle cx={hx} cy={hy} r={2.5} fill="#ffa500" stroke="#000" strokeWidth={1} />
            <text x={hx + 3} y={hy - 3} fill="#000" fontWeight="bold" style={{ fontSize: 11, ...HALO }}>
              {Math.round(samples[activeIdx].elevation * eFactor)} {eu}
            </text>
            <text x={hx + 3} y={hy + 7} fill="#000" fontWeight="bold" style={{ fontSize: 9, ...HALO }}>
              {gradeRounded}% grade
            </text>
          </g>
        )}
      </>
    );
  }

  return (
    <aside
      ref={asideRef}
      aria-label="elevation"
      tabIndex={0}
      className="relative w-full select-none bg-[#f2f2f2] text-[10px]"
      style={{
        height: 274,
        borderTop: "1px solid #ccc",
        outlineOffset: -2,
        touchAction: "none",
      }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onKeyDown={handleKey}
      onBlur={handleLeave}
    >
      {width > 0 && (
        <svg
          width={width}
          height={SVG_H}
          aria-label="Elevation Profile"
          className="block [&_*]:pointer-events-none"
        >
          <g transform={`translate(${ML},${MT})`}>{content}</g>
        </svg>
      )}
      {hasData && !loading && !error && (
        <div className="pointer-events-none absolute right-[4px] top-0 whitespace-nowrap text-[13px] font-bold text-black max-[400px]:text-[11px]">
          <span style={{ marginRight: 5 }}>
            <Icon path={UP_PATH} />
            <span style={numStyle}>
              {Math.round(stats.gain * eFactor)}
              {eu}
            </span>
          </span>
          <span style={{ marginRight: 5 }}>
            <Icon path={DOWN_PATH} />
            <span style={numStyle}>
              {Math.round(stats.loss * eFactor)}
              {eu}
            </span>
          </span>
          <span>{gradeRounded}% grade</span>
        </div>
      )}
    </aside>
  );
}
