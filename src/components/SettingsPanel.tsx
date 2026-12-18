import { Badge, Button, Stat } from "./Primitives";
import type { ScannerSettings } from "@/lib/ble/types";

interface SettingsPanelProps {
  settings: ScannerSettings;
  onChange: (patch: Partial<ScannerSettings>) => void;
  deviceCount: number;
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  suffix,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  hint?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label className="text-[11px] font-medium text-slate-300">{label}</label>
        <span className="font-mono text-[11px] tabular-nums text-sky-300">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(parseFloat(event.target.value))}
        className="mt-1.5 h-1 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-sky-400"
      />
      {hint && <p className="mt-1 text-[10px] leading-tight text-slate-500">{hint}</p>}
    </div>
  );
}

export function SettingsPanel({ settings, onChange, deviceCount }: SettingsPanelProps) {
  return (
    <div className="space-y-4 p-4">
      <Slider
        label="Path-loss exponent (n)"
        value={settings.pathLoss}
        min={1.4}
        max={4}
        step={0.1}
        suffix=""
        hint="2.0 = open air · 2.5-3.0 = office · 3.5+ = heavy clutter"
        onChange={(value) => onChange({ pathLoss: value })}
      />
      <Slider
        label="Reference RSSI @ 1 m"
        value={settings.refRssiAt1m}
        min={-75}
        max={-40}
        step={1}
        suffix=" dBm"
        hint="Fallback when a device does not advertise its TX power"
        onChange={(value) => onChange({ refRssiAt1m: value })}
      />
      <Slider
        label="Smoothing"
        value={settings.smoothing}
        min={0.05}
        max={1}
        step={0.05}
        suffix=""
        hint="Exponential moving average applied to every RSSI sample"
        onChange={(value) => onChange({ smoothing: value })}
      />
      <Slider
        label="RSSI tolerance"
        value={settings.rssiToleranceDb}
        min={1}
        max={8}
        step={0.5}
        suffix=" dB"
        hint="Width of the reported distance band (±)"
        onChange={(value) => onChange({ rssiToleranceDb: value })}
      />
      <Slider
        label="Minimum RSSI"
        value={settings.minRssi}
        min={-100}
        max={-50}
        step={1}
        suffix=" dBm"
        hint="Devices weaker than this are filtered out of the list"
        onChange={(value) => onChange({ minRssi: value })}
      />
      <Slider
        label="Stale timeout"
        value={settings.staleAfterMs / 1000}
        min={2}
        max={60}
        step={1}
        suffix=" s"
        hint="Devices not seen recently are dimmed and dropped"
        onChange={(value) => onChange({ staleAfterMs: value * 1000 })}
      />

      <div className="flex items-center justify-between border-t border-slate-800/70 pt-3">
        <div>
          <div className="text-[11px] font-medium text-slate-300">Distance unit</div>
          <div className="text-[10px] text-slate-500">Metric or imperial</div>
        </div>
        <div className="flex rounded-lg border border-slate-700 p-0.5">
          {(["m", "ft"] as const).map((unit) => (
            <button
              key={unit}
              onClick={() => onChange({ unit })}
              className={`rounded-md px-2.5 py-1 text-[10px] font-medium transition-colors ${
                settings.unit === unit
                  ? "bg-sky-500/20 text-sky-300"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {unit === "m" ? "Metric" : "Imperial"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-slate-800/70 pt-3">
        <Stat label="Tracked" value={deviceCount} hint="devices" />
        <Stat
          label="Model"
          value={`d = 10^((R₁-RSSI)/10n)`}
          hint="log-distance path loss"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone="sky">n = {settings.pathLoss}</Badge>
        <Badge tone="violet">R₁ = {settings.refRssiAt1m} dBm</Badge>
        <Badge tone="emerald">±{settings.rssiToleranceDb} dB</Badge>
      </div>
    </div>
  );
}

export function ActivityLog({
  logs,
  onClear,
}: {
  logs: { id: number; time: number; level: string; message: string }[];
  onClear: () => void;
}) {
  const tone: Record<string, string> = {
    info: "text-slate-400",
    success: "text-emerald-400",
    warn: "text-amber-400",
    error: "text-rose-400",
  };
  return (
    <div className="flex max-h-64 flex-col">
      <div className="flex items-center justify-between border-b border-slate-800/70 px-4 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Activity log
        </span>
        <Button onClick={onClear} className="px-2 py-1 text-[10px]">
          Clear
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-2 font-mono text-[10.5px] leading-relaxed">
        {logs.length === 0 ? (
          <p className="py-4 text-center text-slate-600">No events yet</p>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="flex gap-2 py-0.5">
              <span className="shrink-0 text-slate-600">
                {new Date(entry.time).toLocaleTimeString([], {
                  hour12: false,
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
              <span className={tone[entry.level] ?? "text-slate-400"}>{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
