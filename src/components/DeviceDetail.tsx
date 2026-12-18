import { useState } from "react";
import { SignalChart } from "./SignalChart";
import { Badge, Button, Stat } from "./Primitives";
import {
  formatDistance,
  formatDistanceValue,
  formatTime,
  referenceRssi,
  shortId,
  unitSuffix,
} from "@/lib/ble/distance";
import type { DeviceState, HistoryPoint, ScannerSettings } from "@/lib/ble/types";
import type { GattInfo } from "@/lib/ble/scanner";

interface DeviceDetailProps {
  device: DeviceState | null;
  history: HistoryPoint[];
  settings: ScannerSettings;
  gatt: GattInfo | null;
  onCalibrate: (deviceId: string, distance: number) => void;
  onDisconnect: () => void;
}

function RangeMeter({
  device,
  settings,
}: {
  device: DeviceState;
  settings: ScannerSettings;
}) {
  const max = 30;
  const distance = device.distance ?? 0;
  const pct = Math.min(100, (distance / max) * 100);
  const lowPct = Math.min(100, ((device.distanceLow ?? distance) / max) * 100);
  const highPct = Math.min(100, ((device.distanceHigh ?? distance) / max) * 100);

  return (
    <div className="space-y-2">
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-800/80">
        <div
          className="absolute inset-y-0 rounded-full bg-gradient-to-r from-emerald-400/70 via-sky-400/70 to-violet-400/60"
          style={{ left: `${lowPct}%`, width: `${Math.max(1, highPct - lowPct)}%` }}
        />
        <div
          className="absolute inset-y-0 w-0.5 rounded-full bg-white shadow-[0_0_10px] shadow-white/80"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between font-mono text-[10px] text-slate-500">
        <span>0 {settings.unit}</span>
        <span>range {formatDistance(device.distanceLow, settings.unit)} – {formatDistance(device.distanceHigh, settings.unit)}</span>
        <span>{max} {settings.unit}</span>
      </div>
    </div>
  );
}

export function DeviceDetail({
  device,
  history,
  settings,
  gatt,
  onCalibrate,
  onDisconnect,
}: DeviceDetailProps) {
  const [calibDistance, setCalibDistance] = useState("1");
  const [showServices, setShowServices] = useState(false);

  if (!device) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700/60 bg-slate-800/40">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-6 w-6 text-slate-500">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" strokeLinecap="round" />
          </svg>
        </div>
        <h3 className="text-sm font-semibold text-slate-200">No device selected</h3>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500">
          Select a device from the list to inspect its live signal strength, distance estimate and GATT details.
        </p>
      </div>
    );
  }

  const ref = referenceRssi(device, settings);
  const avg = device.sumRssi / Math.max(1, device.samples);

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="border-b border-slate-800/70 px-4 py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-base font-semibold text-slate-50">{device.name}</h3>
              {device.connected && <Badge tone="emerald">Connected</Badge>}
              {device.calibration && <Badge tone="violet">Calibrated</Badge>}
            </div>
            <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
              ID {shortId(device.id)}
            </p>
          </div>
          {gatt?.connected && (
            <Button variant="danger" onClick={onDisconnect}>
              Disconnect
            </Button>
          )}
        </div>

        {/* Big distance readout */}
        <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Estimated distance
            </div>
            <div className="flex items-baseline gap-1">
              <span className="whitespace-nowrap font-mono text-[34px] font-bold leading-none tabular-nums text-sky-300">
                {formatDistanceValue(device.distance, settings.unit)}
              </span>
              <span className="font-mono text-sm text-sky-300/70">{unitSuffix(settings.unit)}</span>
            </div>
            {device.distanceLow !== null && device.distanceHigh !== null && (
              <div className="mt-1 truncate font-mono text-[10px] tabular-nums text-slate-500">
                range {formatDistance(device.distanceLow, settings.unit)} –{" "}
                {formatDistance(device.distanceHigh, settings.unit)}
              </div>
            )}
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Signal
            </div>
            <div className="whitespace-nowrap font-mono text-2xl font-bold leading-none tabular-nums text-slate-100">
              {Math.round(device.rssi)}
              <span className="ml-1 text-xs font-normal text-slate-500">dBm</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-500">{device.qualityLabel}</div>
          </div>
        </div>

        <div className="mt-3">
          <RangeMeter device={device} settings={settings} />
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-800/70 p-4">
        <Stat label="Quality" value={device.qualityLabel} tone={device.rssi >= -70 ? "emerald" : "amber"} hint={`${device.quality}/100`} />
        <Stat label="Average" value={`${Math.round(avg)}`} hint="dBm averaged" />
        <Stat label="Samples" value={device.samples} hint="packets received" />
        <Stat label="Range" value={`${Math.round(device.minRssi)}…${Math.round(device.maxRssi)}`} hint="dBm min…max" />
        <Stat
          label="Advertised TX"
          value={device.txPower !== null ? `${device.txPower}` : "--"}
          hint={
            device.txPower === null
              ? "not advertised"
              : device.txPower < 0
                ? "dBm · calibrated @1m"
                : "dBm · radio power"
          }
        />
        <Stat label="Reference @1m" value={ref.toFixed(1)} hint="dBm used for ranging" />
      </div>

      {/* Chart */}
      <div className="border-b border-slate-800/70 px-4 py-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Signal history
          </span>
          <div className="flex items-center gap-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-4 rounded-full bg-sky-400" /> RSSI
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-4 rounded-full bg-violet-400" /> Distance
            </span>
          </div>
        </div>
        <SignalChart history={history} />
      </div>

      {/* Calibration */}
      <div className="border-b border-slate-800/70 px-4 py-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Calibration
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          Measured at a known distance, this corrects the reference power for this device. Current reference:{" "}
          <span className="font-mono text-slate-400">{ref.toFixed(1)} dBm @1m</span>
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <input
            type="number"
            step="0.1"
            min="0.1"
            value={calibDistance}
            onChange={(event) => setCalibDistance(event.target.value)}
            className="w-24 rounded-lg border border-slate-700 bg-slate-950/60 px-2.5 py-1.5 font-mono text-xs text-slate-200 outline-none focus:border-sky-500/60"
          />
          <span className="text-xs text-slate-500">m from laptop</span>
          <Button
            variant="primary"
            onClick={() => {
              const value = parseFloat(calibDistance);
              if (Number.isFinite(value) && value > 0) onCalibrate(device.id, value);
            }}
          >
            Calibrate
          </Button>
          {device.calibration && (
            <span className="text-[10px] text-violet-300">
              @ {device.calibration.distance} m
            </span>
          )}
        </div>
      </div>

      {/* Device facts */}
      <div className="px-4 py-3.5 text-[11px]">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Details
        </div>
        <dl className="mt-2 space-y-1.5">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">RSSI range</dt>
            <dd className="font-mono text-slate-300">
              {Math.round(device.minRssi)} … {Math.round(device.maxRssi)} dBm
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">First seen</dt>
            <dd className="font-mono text-slate-300">{formatTime(device.firstSeen)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Last seen</dt>
            <dd className="font-mono text-slate-300">{formatTime(device.lastSeen)}</dd>
          </div>
          {gatt?.battery != null && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Battery</dt>
              <dd className="font-mono text-slate-300">{gatt.battery}%</dd>
            </div>
          )}
          {gatt?.manufacturer && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Manufacturer</dt>
              <dd className="truncate font-mono text-slate-300">{gatt.manufacturer}</dd>
            </div>
          )}
          {gatt?.model && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Model</dt>
              <dd className="truncate font-mono text-slate-300">{gatt.model}</dd>
            </div>
          )}
          {gatt?.firmware && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Firmware</dt>
              <dd className="truncate font-mono text-slate-300">{gatt.firmware}</dd>
            </div>
          )}
          {gatt?.hardware && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Hardware</dt>
              <dd className="truncate font-mono text-slate-300">{gatt.hardware}</dd>
            </div>
          )}
          {device.uuids.length > 0 && (
            <div className="flex justify-between gap-4">
              <dt className="shrink-0 text-slate-500">Services</dt>
              <dd className="truncate font-mono text-slate-300">{device.uuids.join(", ")}</dd>
            </div>
          )}
          {device.manufacturerIds.length > 0 && (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Manufacturers</dt>
              <dd className="font-mono text-slate-300">
                {device.manufacturerIds.map((id) => `0x${id.toString(16).padStart(4, "0")}`).join(", ")}
              </dd>
            </div>
          )}
        </dl>
      </div>

      {/* GATT tree */}
      {gatt?.connected && gatt.services.length > 0 && (
        <div className="mt-auto border-t border-slate-800/70 px-4 py-3.5">
          <button
            onClick={() => setShowServices((prev) => !prev)}
            className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-300"
          >
            GATT services ({gatt.services.length})
            <span className="text-slate-600">{showServices ? "−" : "+"}</span>
          </button>
          {showServices && (
            <div className="mt-2 space-y-2">
              {gatt.services.map((service) => (
                <div key={service.uuid} className="rounded-lg border border-slate-800 bg-slate-950/40 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-200">{service.name}</span>
                    <span className="font-mono text-[10px] text-slate-500">{service.uuid}</span>
                  </div>
                  {service.characteristics.map((characteristic) => (
                    <div key={characteristic.uuid} className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-slate-400">{characteristic.uuid}</span>
                      <span className="truncate text-[9px] text-slate-600">{characteristic.properties || "—"}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
