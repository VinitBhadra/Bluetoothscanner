import { Badge, Button, EmptyState, SignalBars } from "./Primitives";
import { formatDistance, relativeTime, shortId } from "@/lib/ble/distance";
import type { DeviceState, ScannerSettings } from "@/lib/ble/types";
import type { SortKey } from "@/hooks/useBleScanner";

interface DeviceTableProps {
  devices: DeviceState[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  settings: ScannerSettings;
  sortKey: SortKey;
  onSort: (key: SortKey) => void;
  isScanning: boolean;
}

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "distance", label: "Distance" },
  { key: "rssi", label: "Signal" },
  { key: "name", label: "Name" },
  { key: "recent", label: "Last seen" },
];

function qualityTone(device: DeviceState): "emerald" | "sky" | "amber" | "rose" {
  if (device.rssi >= -62) return "emerald";
  if (device.rssi >= -75) return "sky";
  if (device.rssi >= -85) return "amber";
  return "rose";
}

export function DeviceTable({
  devices,
  selectedId,
  onSelect,
  settings,
  sortKey,
  onSort,
  isScanning,
}: DeviceTableProps) {
  if (devices.length === 0) {
    return (
      <EmptyState
        title={isScanning ? "Scanning for nearby devices…" : "No BLE devices yet"}
        description={
          isScanning
            ? "Devices appear automatically as soon as they advertise. Keep your target device powered on and in pairing mode."
            : "Start a scan to discover nearby Bluetooth Low Energy devices, then read their live signal strength and estimated distance."
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500">
            <th className="px-4 py-2 font-medium">Device</th>
            <th className="px-3 py-2 font-medium">
              <button
                onClick={() => onSort("rssi")}
                className="inline-flex items-center gap-1 hover:text-slate-300"
              >
                Signal
                {sortKey === "rssi" && <span className="text-sky-400">▾</span>}
              </button>
            </th>
            <th className="px-3 py-2 font-medium">
              <button
                onClick={() => onSort("distance")}
                className="inline-flex items-center gap-1 hover:text-slate-300"
              >
                Distance
                {sortKey === "distance" && <span className="text-sky-400">▾</span>}
              </button>
            </th>
            <th className="px-3 py-2 font-medium">Quality</th>
            <th className="px-3 py-2 font-medium">Source</th>
            <th className="px-3 py-2 font-medium">
              <button
                onClick={() => onSort("recent")}
                className="inline-flex items-center gap-1 hover:text-slate-300"
              >
                Last seen
                {sortKey === "recent" && <span className="text-sky-400">▾</span>}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {devices.map((device) => {
            const active = device.id === selectedId;
            const stale = Date.now() - device.lastSeen > settings.staleAfterMs;
            return (
              <tr
                key={device.id}
                onClick={() => onSelect(device.id)}
                className={`cursor-pointer border-b border-slate-800/40 transition-colors ${
                  active
                    ? "bg-sky-500/[0.08]"
                    : "hover:bg-slate-800/30"
                }`}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        stale ? "bg-slate-600" : "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400/60"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-slate-100">
                        {device.name}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-500">
                        {shortId(device.id)}
                        {device.uuids.length > 0 && ` · ${device.uuids.slice(0, 3).join(", ")}`}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <SignalBars rssi={device.rssi} />
                    <span className="font-mono text-[13px] tabular-nums text-slate-200">
                      {Math.round(device.rssi)}
                    </span>
                    <span className="text-[10px] text-slate-500">dBm</span>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="font-mono text-[13px] font-semibold tabular-nums text-sky-300">
                    {formatDistance(device.distance, settings.unit)}
                  </div>
                  {device.distanceLow !== null && device.distanceHigh !== null && (
                    <div className="font-mono text-[10px] tabular-nums text-slate-500">
                      ±{formatDistance(
                        Math.max(
                          0,
                          (device.distanceHigh - device.distanceLow) / 2,
                        ),
                        settings.unit,
                      )}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <Badge tone={qualityTone(device)}>{device.qualityLabel}</Badge>
                </td>
                <td className="px-3 py-2.5">
                  <Badge tone={device.source === "demo" ? "violet" : device.source === "gatt" ? "emerald" : "sky"}>
                    {device.source === "demo" ? "Simulated" : device.source === "gatt" ? "GATT" : "Scan"}
                  </Badge>
                </td>
                <td className="px-3 py-2.5 text-[11px] text-slate-500">
                  {relativeTime(device.lastSeen)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 px-4 py-2.5">
        <span className="text-[11px] text-slate-500">
          {devices.length} device{devices.length === 1 ? "" : "s"} in range
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-slate-600">Sort</span>
          {SORT_OPTIONS.map((option) => (
            <Button
              key={option.key}
              onClick={() => onSort(option.key)}
              className={`px-2 py-1 text-[10px] ${
                sortKey === option.key
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  : "text-slate-400"
              }`}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
