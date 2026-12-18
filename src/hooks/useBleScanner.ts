import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BleScanner, type GattInfo, type ScanStatus } from "@/lib/ble/scanner";
import { DemoScanner } from "@/lib/ble/demo";
import {
  calibrateRefRssi,
  distanceBand,
  ema,
  referenceRssi,
  rssiToDistance,
  signalQuality,
} from "@/lib/ble/distance";
import type {
  DeviceState,
  HistoryPoint,
  LogEntry,
  LogLevel,
  RawObservation,
  ScannerSettings,
} from "@/lib/ble/types";

const DEFAULT_SETTINGS: ScannerSettings = {
  pathLoss: 2.6,
  refRssiAt1m: -59,
  smoothing: 0.4,
  staleAfterMs: 15000,
  minRssi: -95,
  rssiToleranceDb: 3,
  unit: "m",
};

const HISTORY_LIMIT = 120;

export type SortKey = "distance" | "rssi" | "name" | "recent";

export interface UseBleScannerResult {
  devices: DeviceState[];
  logs: LogEntry[];
  status: ScanStatus;
  gatt: GattInfo | null;
  settings: ScannerSettings;
  selectedId: string | null;
  selected: DeviceState | null;
  history: HistoryPoint[];
  sortKey: SortKey;
  search: string;
  support: {
    bluetooth: boolean;
    secureContext: boolean;
    experimentalScan: boolean;
    available: boolean;
  };
  demoRunning: boolean;
  setSettings: (patch: Partial<ScannerSettings>) => void;
  setSelectedId: (id: string | null) => void;
  setSortKey: (key: SortKey) => void;
  setSearch: (value: string) => void;
  startScan: () => Promise<void>;
  stopScan: () => Promise<void>;
  startDemo: () => void;
  stopDemo: () => void;
  pickDevice: () => Promise<void>;
  calibrate: (deviceId: string, distance: number) => void;
  clearDevices: () => void;
  clearLogs: () => void;
  exportReport: (format: "json" | "csv") => void;
}

export function useBleScanner(): UseBleScannerResult {
  const [devices, setDevices] = useState<Record<string, DeviceState>>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [status, setStatus] = useState<ScanStatus>({ state: "idle", mode: "scan" });
  const [gatt, setGatt] = useState<GattInfo | null>(null);
  const [settings, setSettingsState] = useState<ScannerSettings>(DEFAULT_SETTINGS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("distance");
  const [search, setSearch] = useState("");

  const historyRef = useRef<Record<string, HistoryPoint[]>>({});
  const [historyVersion, setHistoryVersion] = useState(0);
  const logIdRef = useRef(0);
  const settingsRef = useRef(settings);
  const devicesRef = useRef<Record<string, DeviceState>>({});
  const [tick, setTick] = useState(0);
  const scannerRef = useRef<BleScanner | null>(null);
  const demoRef = useRef<DemoScanner | null>(null);
  const [demoRunning, setDemoRunning] = useState(false);

  settingsRef.current = settings;

  const [support, setSupport] = useState({
    bluetooth: false,
    secureContext: false,
    experimentalScan: false,
    available: false,
  });

  useEffect(() => {
    setSupport({
      bluetooth: BleScanner.isSupported(),
      secureContext: BleScanner.isSecure(),
      experimentalScan: BleScanner.hasExperimentalScan(),
      available: false,
    });
    void BleScanner.isAvailable().then((available) =>
      setSupport((prev) => ({ ...prev, available })),
    );
  }, []);

  // Re-evaluate stale devices and relative timestamps once per second.
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const log = useCallback((level: LogLevel, message: string) => {
    const entry: LogEntry = { id: logIdRef.current++, time: Date.now(), level, message };
    setLogs((prev) => [entry, ...prev].slice(0, 200));
  }, []);

  const handleObservation = useCallback(
    (observation: RawObservation) => {
      const now = Date.now();
      const current = settingsRef.current;

      setDevices((prev) => {
        const existing = prev[observation.id];
        const smoothed = ema(existing?.rssi ?? null, observation.rssi, current.smoothing);
        const quality = signalQuality(smoothed);

        const device: DeviceState = existing
          ? {
              ...existing,
              name: observation.name || existing.name,
              rssi: smoothed,
              rawRssi: observation.rssi,
              minRssi: Math.min(existing.minRssi, observation.rssi),
              maxRssi: Math.max(existing.maxRssi, observation.rssi),
              sumRssi: existing.sumRssi + observation.rssi,
              samples: existing.samples + 1,
              txPower: observation.txPower ?? existing.txPower,
              uuids: observation.uuids.length ? observation.uuids : existing.uuids,
              manufacturerIds: observation.manufacturerIds.length
                ? observation.manufacturerIds
                : existing.manufacturerIds,
              lastSeen: now,
              quality: quality.score,
              qualityLabel: quality.label,
            }
          : {
              id: observation.id,
              name: observation.name,
              source: observation.source,
              rssi: smoothed,
              rawRssi: observation.rssi,
              minRssi: observation.rssi,
              maxRssi: observation.rssi,
              sumRssi: observation.rssi,
              samples: 1,
              txPower: observation.txPower,
              uuids: observation.uuids,
              manufacturerIds: observation.manufacturerIds,
              firstSeen: now,
              lastSeen: now,
              distance: null,
              distanceLow: null,
              distanceHigh: null,
              quality: quality.score,
              qualityLabel: quality.label,
              connected: observation.source === "gatt",
              battery: null,
              calibration: null,
            };

        const ref = referenceRssi(device, current);
        const distance = rssiToDistance(device.rssi, ref, current.pathLoss);
        const band = distanceBand(device.rssi, ref, current.pathLoss, current.rssiToleranceDb);
        device.distance = distance;
        device.distanceLow = band.low;
        device.distanceHigh = band.high;

        const next = { ...prev, [observation.id]: device };
        devicesRef.current = next;
        return next;
      });

      const list = historyRef.current[observation.id] ?? [];
      // Prefer the device's own reference (advertised TX power or a manual
      // calibration) so the plotted distance matches the live estimate.
      const known = devicesRef.current[observation.id];
      const ref = referenceRssi(
        {
          txPower: known?.txPower ?? observation.txPower,
          calibration: known?.calibration ?? null,
        },
        settingsRef.current,
      );
      list.push({
        t: now,
        rssi: observation.rssi,
        distance: rssiToDistance(observation.rssi, ref, settingsRef.current.pathLoss),
      });
      if (list.length > HISTORY_LIMIT) list.shift();
      historyRef.current[observation.id] = list;
      setHistoryVersion((v) => v + 1);
    },
    [],
  );

  const scanner = useMemo(() => {
    const instance = new BleScanner({
      onObservation: handleObservation,
      onStatus: (next) => setStatus(next),
      onLog: log,
      onGatt: (info) => setGatt(info),
    });
    scannerRef.current = instance;
    return instance;
  }, [handleObservation, log]);

  useEffect(
    () => () => {
      void scanner.stop();
      demoRef.current?.stop();
    },
    [scanner],
  );

  const startScan = useCallback(async () => {
    try {
      await scanner.startContinuousScan();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log("error", message);
      setStatus({ state: "error", mode: "scan", message });
    }
  }, [scanner, log]);

  const stopScan = useCallback(async () => {
    await scanner.stop();
  }, [scanner]);

  const startDemo = useCallback(() => {
    const demo = demoRef.current ?? new DemoScanner();
    demoRef.current = demo;
    demo.start(handleObservation);
    setDemoRunning(true);
    setStatus({ state: "scanning", mode: "demo", message: "Simulated scan running" });
    log("info", "Demo mode started - simulated BLE devices are being reported.");
  }, [handleObservation, log]);

  const stopDemo = useCallback(() => {
    demoRef.current?.stop();
    setDemoRunning(false);
    setStatus({ state: "idle", mode: "demo" });
    log("info", "Demo mode stopped.");
  }, [log]);

  const pickDevice = useCallback(async () => {
    try {
      const device = await scanner.pickAndConnect();
      setSelectedId(device.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/cancelled|canceled/i.test(message)) {
        log("error", message);
        setStatus({ state: "error", mode: "gatt", message });
      } else {
        log("info", "Device selection cancelled.");
      }
    }
  }, [scanner, log]);

  const calibrate = useCallback(
    (deviceId: string, distance: number) => {
      setDevices((prev) => {
        const device = prev[deviceId];
        if (!device) return prev;
        const refRssi = calibrateRefRssi(device.rssi, distance, settingsRef.current.pathLoss);
        const updated: DeviceState = {
          ...device,
          calibration: { refRssi, distance },
        };
        const ref = referenceRssi(updated, settingsRef.current);
        const band = distanceBand(
          updated.rssi,
          ref,
          settingsRef.current.pathLoss,
          settingsRef.current.rssiToleranceDb,
        );
        updated.distance = rssiToDistance(updated.rssi, ref, settingsRef.current.pathLoss);
        updated.distanceLow = band.low;
        updated.distanceHigh = band.high;
        const next = { ...prev, [deviceId]: updated };
        devicesRef.current = next;
        return next;
      });
      log("success", `Calibrated device at ${distance} m.`);
    },
    [log],
  );

  const clearDevices = useCallback(() => {
    setDevices({});
    historyRef.current = {};
    setHistoryVersion((v) => v + 1);
    setSelectedId(null);
    log("info", "Cleared device list.");
  }, [log]);

  const clearLogs = useCallback(() => setLogs([]), []);

  const setSettings = useCallback((patch: Partial<ScannerSettings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      return next;
    });
  }, []);

  const deviceList = useMemo(() => Object.values(devices), [devices]);

  const visibleDevices = useMemo(() => {
    void tick;
    const now = Date.now();
    const filtered = deviceList.filter((device) => {
      if (device.rssi < settings.minRssi) return false;
      if (now - device.lastSeen > settings.staleAfterMs && device.source !== "demo") return false;
      if (!search.trim()) return true;
      const term = search.trim().toLowerCase();
      return (
        device.name.toLowerCase().includes(term) ||
        device.id.toLowerCase().includes(term) ||
        device.uuids.some((u) => u.toLowerCase().includes(term))
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sortKey) {
        case "rssi":
          return b.rssi - a.rssi;
        case "name":
          return a.name.localeCompare(b.name);
        case "recent":
          return b.lastSeen - a.lastSeen;
        default:
          return (a.distance ?? Infinity) - (b.distance ?? Infinity);
      }
    });
    return sorted;
  }, [deviceList, search, sortKey, settings.minRssi, settings.staleAfterMs, tick]);

  const selected = selectedId ? (devices[selectedId] ?? null) : null;

  const history = useMemo(() => {
    void historyVersion;
    return selectedId ? (historyRef.current[selectedId] ?? []) : [];
  }, [selectedId, historyVersion]);

  const exportReport = useCallback(
    (format: "json" | "csv") => {
      const rows = deviceList.map((device) => ({
        name: device.name,
        id: device.id,
        source: device.source,
        rssi: Math.round(device.rssi),
        minRssi: Math.round(device.minRssi),
        maxRssi: Math.round(device.maxRssi),
        averageRssi: Math.round(device.sumRssi / Math.max(1, device.samples)),
        samples: device.samples,
        txPower: device.txPower,
        referenceRssiAt1m: referenceRssi(device, settings),
        distanceMeters: device.distance === null ? null : Number(device.distance.toFixed(2)),
        distanceLowMeters:
          device.distanceLow === null ? null : Number(device.distanceLow.toFixed(2)),
        distanceHighMeters:
          device.distanceHigh === null ? null : Number(device.distanceHigh.toFixed(2)),
        uuids: device.uuids.join(" "),
        manufacturerIds: device.manufacturerIds.join(" "),
        firstSeen: new Date(device.firstSeen).toISOString(),
        lastSeen: new Date(device.lastSeen).toISOString(),
      }));

      let blob: Blob;
      let filename: string;
      if (format === "csv") {
        const header = Object.keys(rows[0] ?? { name: "" }).join(",");
        const body = rows
          .map((row) =>
            Object.values(row)
              .map((value) => {
                const text = value === null ? "" : String(value);
                return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
              })
              .join(","),
          )
          .join("\n");
        blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8" });
        filename = "ble-ranging-report.csv";
      } else {
        blob = new Blob([JSON.stringify({ generatedAt: new Date().toISOString(), devices: rows }, null, 2)], {
          type: "application/json",
        });
        filename = "ble-ranging-report.json";
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      log("success", `Exported ${rows.length} device${rows.length === 1 ? "" : "s"} as ${format.toUpperCase()}.`);
    },
    [deviceList, settings, log],
  );

  return {
    devices: visibleDevices,
    logs,
    status,
    gatt,
    settings,
    selectedId,
    selected,
    history,
    sortKey,
    search,
    support,
    demoRunning,
    setSettings,
    setSelectedId,
    setSortKey,
    setSearch,
    startScan,
    stopScan,
    startDemo,
    stopDemo,
    pickDevice,
    calibrate,
    clearDevices,
    clearLogs,
    exportReport,
  };
}
