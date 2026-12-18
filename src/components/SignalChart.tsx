import { useMemo } from "react";
import type { HistoryPoint } from "@/lib/ble/types";

interface SignalChartProps {
  history: HistoryPoint[];
  className?: string;
  height?: number;
}

const WIDTH = 640;
const HEIGHT = 190;
const PAD = { top: 16, right: 34, bottom: 26, left: 40 };

/**
 * Dual-axis timeline: RSSI as a filled area (left axis) with the estimated
 * distance drawn as a dashed line (right axis).
 */
export function SignalChart({ history, className, height = HEIGHT }: SignalChartProps) {
  const model = useMemo(() => {
    if (history.length < 2) return null;

    const innerW = WIDTH - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;

    const rssiValues = history.map((p) => p.rssi);
    let rssiMin = Math.min(...rssiValues);
    let rssiMax = Math.max(...rssiValues);
    const span = Math.max(4, rssiMax - rssiMin);
    rssiMin = Math.floor((rssiMin - span * 0.3) / 5) * 5;
    rssiMax = Math.ceil((rssiMax + span * 0.3) / 5) * 5;
    if (rssiMax - rssiMin < 10) {
      rssiMin -= 5;
      rssiMax += 5;
    }

    const distances = history
      .map((p) => p.distance)
      .filter((d): d is number => d !== null && Number.isFinite(d));
    const distMax = distances.length ? Math.max(...distances) * 1.2 : 10;

    const x = (i: number) => PAD.left + (i / (history.length - 1)) * innerW;
    const yRssi = (v: number) =>
      PAD.top + innerH - ((v - rssiMin) / Math.max(1, rssiMax - rssiMin)) * innerH;
    const yDist = (v: number) => PAD.top + innerH - (v / Math.max(0.5, distMax)) * innerH;

    const rssiPoints = history.map((p, i) => `${x(i).toFixed(1)},${yRssi(p.rssi).toFixed(1)}`);
    const rssiPath = `M${rssiPoints.join(" L")}`;
    const areaPath = `${rssiPath} L${x(history.length - 1).toFixed(1)},${(PAD.top + innerH).toFixed(1)} L${x(0).toFixed(1)},${(PAD.top + innerH).toFixed(1)} Z`;

    const distPoints: string[] = [];
    history.forEach((p, i) => {
      if (p.distance === null || !Number.isFinite(p.distance)) return;
      distPoints.push(`${x(i).toFixed(1)},${yDist(p.distance).toFixed(1)}`);
    });
    const distancePath = distPoints.length > 1 ? `M${distPoints.join(" L")}` : "";

    const rssiTicks = [rssiMax, rssiMin].map((v) => ({ value: v, y: yRssi(v) }));
    const distanceTicks = [distMax, distMax / 2].map((v) => ({ value: v, y: yDist(v) }));

    return {
      rssiPath,
      areaPath,
      distancePath,
      rssiTicks,
      distanceTicks,
      latest: history[history.length - 1],
      latestX: x(history.length - 1),
      latestY: yRssi(history[history.length - 1].rssi),
    };
  }, [history]);

  if (!model) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-dashed border-slate-700/70 bg-slate-900/40 text-xs text-slate-500 ${className ?? ""}`}
        style={{ height }}
      >
        Collecting signal samples…
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={`w-full ${className ?? ""}`}
      style={{ height }}
      preserveAspectRatio="none"
      role="img"
      aria-label="Signal strength and distance over time"
    >
      <defs>
        <linearGradient id="rssiFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="rssiStroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#a78bfa" />
        </linearGradient>
      </defs>

      {/* gridlines */}
      {model.rssiTicks.map((tick) => (
        <line
          key={`grid-${tick.value}`}
          x1={PAD.left}
          x2={WIDTH - PAD.right}
          y1={tick.y}
          y2={tick.y}
          stroke="#1e293b"
          strokeWidth={1}
          strokeDasharray="4 5"
        />
      ))}
      <line
        x1={PAD.left}
        x2={WIDTH - PAD.right}
        y1={HEIGHT - PAD.bottom}
        y2={HEIGHT - PAD.bottom}
        stroke="#334155"
        strokeWidth={1}
      />

      {/* axis labels */}
      {model.rssiTicks.map((tick) => (
        <text
          key={`rssi-${tick.value}`}
          x={PAD.left - 6}
          y={tick.y + 3.5}
          textAnchor="end"
          className="fill-slate-400 text-[11px] font-mono"
        >
          {Math.round(tick.value)}
        </text>
      ))}
      {model.distanceTicks.map((tick) => (
        <text
          key={`dist-${tick.value}`}
          x={WIDTH - PAD.right + 6}
          y={tick.y + 3.5}
          textAnchor="start"
          className="fill-violet-300/80 text-[11px] font-mono"
        >
          {tick.value >= 10 ? tick.value.toFixed(0) : tick.value.toFixed(1)}
        </text>
      ))}
      <text
        x={WIDTH - PAD.right + 6}
        y={HEIGHT - PAD.bottom - 6}
        textAnchor="start"
        className="fill-violet-300/60 text-[9px]"
      >
        m
      </text>

      {/* series */}
      <path d={model.areaPath} fill="url(#rssiFill)" />
      {model.distancePath && (
        <path
          d={model.distancePath}
          fill="none"
          stroke="#c084fc"
          strokeWidth={2}
          strokeDasharray="6 4"
          strokeLinejoin="round"
          opacity={0.95}
        />
      )}
      <path
        d={model.rssiPath}
        fill="none"
        stroke="url(#rssiStroke)"
        strokeWidth={2.25}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      <circle
        cx={model.latestX}
        cy={model.latestY}
        r={4}
        fill="#22d3ee"
        stroke="#0f172a"
        strokeWidth={2}
      />
    </svg>
  );
}
