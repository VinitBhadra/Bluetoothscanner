import { useEffect, useMemo, useState } from "react";
import { useBleScanner } from "@/hooks/useBleScanner";
import { DeviceTable } from "@/components/DeviceTable";
import { DeviceDetail } from "@/components/DeviceDetail";
import { ActivityLog, SettingsPanel } from "@/components/SettingsPanel";
import { Badge, Button, Card, SectionTitle, Stat } from "@/components/Primitives";
import { cn } from "@/utils/cn";

export default function App() {
  const scanner = useBleScanner();
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(Date.now());

  // Keep relative timestamps ticking so "last seen" stays accurate.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const { support, status, devices, settings } = scanner;

  const closest = useMemo(() => {
    const withDistance = devices.filter((device) => device.distance !== null);
    if (withDistance.length === 0) return null;
    return withDistance.reduce((best, device) =>
      (device.distance ?? Infinity) < (best.distance ?? Infinity) ? device : best,
    );
  }, [devices]);

  const averageDistance = useMemo(() => {
    const withDistance = devices.filter((device) => device.distance !== null);
    if (withDistance.length === 0) return null;
    return (
      withDistance.reduce((sum, device) => sum + (device.distance ?? 0), 0) / withDistance.length
    );
  }, [devices]);

  const isScanning = status.state === "scanning" || status.state === "connected";
  const activeCount = devices.filter((device) => now - device.lastSeen < settings.staleAfterMs).length;

  const handleSearch = (value: string) => {
    setSearch(value);
    scanner.setSearch(value);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute -right-32 top-1/3 h-96 w-96 rounded-full bg-violet-500/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-emerald-500/[0.07] blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {/* ---------------------------------------------------------- Header */}
        <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-cyan-400 shadow-lg shadow-sky-500/25">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-6 w-6 text-slate-950">
                <path d="M7 7a10 10 0 0 1 10 10M7 12a5 5 0 0 1 5 5" strokeLinecap="round" />
                <circle cx="18" cy="18" r="1.5" fill="currentColor" stroke="none" />
                <path d="M7 4a14 14 0 0 1 13 13" strokeLinecap="round" opacity=".5" />
              </svg>
              {isScanning && (
                <span className="absolute inset-0 animate-ping rounded-xl bg-sky-400/30" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
                BLE Range Finder
              </h1>
              <p className="text-xs text-slate-500">
                Scan nearby Bluetooth Low Energy devices and estimate how far they are from your laptop
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => void scanner.startScan()} disabled={isScanning && status.mode === "scan"}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-3.5 w-3.5">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v4M12 18v4M2 12h4M18 12h4" strokeLinecap="round" />
              </svg>
              Scan devices
            </Button>
            <Button onClick={() => void scanner.pickDevice()} disabled={status.state === "connecting"}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-3.5 w-3.5">
                <path d="M7 7a10 10 0 0 1 10 10M7 12a5 5 0 0 1 5 5" strokeLinecap="round" />
                <circle cx="18" cy="18" r="1.5" fill="currentColor" stroke="none" />
              </svg>
              Connect device
            </Button>
            {scanner.demoRunning ? (
              <Button variant="danger" onClick={scanner.stopDemo}>
                Stop demo
              </Button>
            ) : (
              <Button variant="success" onClick={scanner.startDemo}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-3.5 w-3.5">
                  <path d="M5 3v18M9 7l10 5-10 5V7Z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Demo mode
              </Button>
            )}
            <Button onClick={() => void scanner.stopScan()} disabled={status.state === "idle"}>
              Stop
            </Button>
          </div>
        </header>

        {/* ---------------------------------------------------------- Status */}
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="flex items-center justify-between px-4 py-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Scanner</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-100">
                {status.state === "scanning"
                  ? "Scanning"
                  : status.state === "connected"
                    ? "Connected"
                    : status.state === "connecting"
                      ? "Connecting"
                      : status.state === "error"
                        ? "Error"
                        : "Idle"}
              </div>
            </div>
            <Badge tone={status.state === "error" ? "rose" : isScanning ? "emerald" : "slate"}>
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  status.state === "error"
                    ? "bg-rose-400"
                    : isScanning
                      ? "animate-pulse bg-emerald-400"
                      : "bg-slate-500",
                )}
              />
              {status.mode === "demo" ? "SIM" : status.mode === "gatt" ? "GATT" : "SCAN"}
            </Badge>
          </Card>

          <Card className="flex items-center justify-between px-4 py-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Devices in range</div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-100">
                {activeCount}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Nearest</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-sky-300">
                {closest?.distance !== null && closest?.distance !== undefined
                  ? `${closest.distance.toFixed(1)} m`
                  : "--"}
              </div>
            </div>
          </Card>

          <Card className="flex items-center justify-between px-4 py-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Average distance</div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-violet-300">
                {averageDistance !== null ? `${averageDistance.toFixed(1)} m` : "--"}
              </div>
            </div>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-7 w-7 text-violet-400/60">
              <path d="M3 20h18M6 16v-4M11 16V8M16 16v-6M21 16V4" strokeLinecap="round" />
            </svg>
          </Card>

          <Card className="flex flex-col justify-center gap-1.5 px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Browser support</div>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={support.bluetooth ? "emerald" : "rose"}>
                Web Bluetooth {support.bluetooth ? "✓" : "✕"}
              </Badge>
              <Badge tone={support.secureContext ? "emerald" : "rose"}>
                HTTPS {support.secureContext ? "✓" : "✕"}
              </Badge>
              <Badge tone={support.experimentalScan ? "emerald" : "amber"}>
                Live scan {support.experimentalScan ? "✓" : "flag"}
              </Badge>
            </div>
          </Card>
        </div>

        {/* ------------------------------------------------------- Warning */}
        {!support.bluetooth && (
          <Card className="mb-5 border-amber-500/30 bg-amber-500/[0.07] px-4 py-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-amber-400">⚠</span>
              <div className="text-xs leading-relaxed text-amber-100/90">
                <span className="font-semibold">Web Bluetooth is unavailable in this browser.</span>{" "}
                Use Chrome or Edge on desktop/Android over <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[10px]">https://</code> or{" "}
                <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[10px]">localhost</code>. Firefox and Safari do not implement it. You can still explore the
                interface with <span className="font-semibold">Demo mode</span>.
              </div>
            </div>
          </Card>
        )}

        {support.bluetooth && !support.experimentalScan && (
          <Card className="mb-5 border-sky-500/25 bg-sky-500/[0.06] px-4 py-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-sky-400">ℹ</span>
              <div className="text-xs leading-relaxed text-sky-100/90">
                <span className="font-semibold">Continuous RSSI scanning needs an experimental flag.</span>{" "}
                Open <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[10px]">chrome://flags/#enable-experimental-web-platform-features</code>, enable
                it and restart the browser to unlock <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[10px]">requestLEScan()</code>. Until then, use{" "}
                <span className="font-semibold">Connect device</span> which reads the RSSI characteristic (0x2A19) over GATT.
              </div>
            </div>
          </Card>
        )}

        {/* ------------------------------------------------------- Main grid */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            <Card className="overflow-hidden">
              <SectionTitle
                icon={
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M7 7a10 10 0 0 1 10 10M7 12a5 5 0 0 1 5 5" strokeLinecap="round" />
                    <path d="M7 4a14 14 0 0 1 13 13" strokeLinecap="round" opacity=".5" />
                  </svg>
                }
                title="Nearby BLE devices"
                subtitle="Live RSSI readings converted into an estimated distance"
                action={
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <input
                      type="search"
                      value={search}
                      onChange={(event) => handleSearch(event.target.value)}
                      placeholder="Filter by name, id or service…"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-600 outline-none focus:border-sky-500/60 sm:w-56"
                    />
                    <Button onClick={scanner.clearDevices} className="px-2 py-1.5 text-[10px]">
                      Clear
                    </Button>
                  </div>
                }
              />
              <DeviceTable
                devices={devices}
                selectedId={scanner.selectedId}
                onSelect={scanner.setSelectedId}
                settings={settings}
                sortKey={scanner.sortKey}
                onSort={scanner.setSortKey}
                isScanning={isScanning}
              />
            </Card>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card className="overflow-hidden">
                <SectionTitle
                  icon={
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4">
                      <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                      <circle cx="9" cy="12" r="2" fill="currentColor" stroke="none" />
                    </svg>
                  }
                  title="Ranging model"
                  subtitle="Log-distance path-loss parameters"
                />
                <SettingsPanel settings={settings} onChange={scanner.setSettings} deviceCount={devices.length} />
              </Card>

              <Card className="overflow-hidden">
                <ActivityLog logs={scanner.logs} onClear={scanner.clearLogs} />
              </Card>
            </div>
          </div>

          {/* ---------------------------------------------------- Detail side */}
          <div className="space-y-4">
            <Card className="overflow-hidden xl:sticky xl:top-5 xl:max-h-[calc(100vh-2.5rem)] xl:overflow-y-auto">
              <SectionTitle
                icon={
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" strokeLinecap="round" />
                  </svg>
                }
                title="Device details"
                subtitle="Signal strength, range and GATT tree"
              />
              <DeviceDetail
                device={scanner.selected}
                history={scanner.history}
                settings={settings}
                gatt={scanner.gatt}
                onCalibrate={scanner.calibrate}
                onDisconnect={() => void scanner.stopScan()}
              />
            </Card>

            <Card className="px-4 py-3">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Export" value="JSON · CSV" hint="Full ranging report" />
                <div className="flex flex-col gap-1.5">
                  <Button onClick={() => scanner.exportReport("csv")} className="w-full">
                    Export CSV
                  </Button>
                  <Button onClick={() => scanner.exportReport("json")} className="w-full">
                    Export JSON
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </div>

        <footer className="mt-6 border-t border-slate-800/60 pt-4 text-[10.5px] leading-relaxed text-slate-600">
          Distance is estimated from the received signal strength using the log-distance path-loss model and is
          approximate — walls, bodies and interference all reduce accuracy. All scanning happens locally in your
          browser; no data leaves this device.
        </footer>
      </div>
    </div>
  );
}
