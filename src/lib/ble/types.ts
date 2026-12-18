export type SourceKind = "scan" | "gatt" | "demo";

export type LogLevel = "info" | "success" | "warn" | "error";

export interface LogEntry {
  id: number;
  time: number;
  level: LogLevel;
  message: string;
}

/** A single RSSI observation coming from any of the transports. */
export interface RawObservation {
  id: string;
  name: string;
  rssi: number;
  /** TX power advertised by the device, in dBm (reference at 1 m). */
  txPower: number | null;
  uuids: string[];
  manufacturerIds: number[];
  source: SourceKind;
}

export interface Calibration {
  /** Reference RSSI measured at the calibration distance (dBm @ 1 m equivalent). */
  refRssi: number;
  distance: number;
}

export interface DeviceState {
  id: string;
  name: string;
  source: SourceKind;
  /** Smoothed RSSI in dBm. */
  rssi: number;
  rawRssi: number;
  minRssi: number;
  maxRssi: number;
  sumRssi: number;
  samples: number;
  txPower: number | null;
  uuids: string[];
  manufacturerIds: number[];
  firstSeen: number;
  lastSeen: number;
  distance: number | null;
  distanceLow: number | null;
  distanceHigh: number | null;
  quality: number;
  qualityLabel: string;
  connected: boolean;
  battery: number | null;
  calibration: Calibration | null;
}

export interface HistoryPoint {
  t: number;
  rssi: number;
  /** Distance computed at sample time (may be recomputed after calibration). */
  distance: number | null;
}

export interface ScannerSettings {
  /** Log-distance path-loss exponent. 2.0 = free space, 3-4 = indoors. */
  pathLoss: number;
  /** Expected RSSI at 1 m when the device does not advertise its TX power. */
  refRssiAt1m: number;
  /** Exponential moving-average factor for RSSI smoothing (0-1). */
  smoothing: number;
  /** Devices not seen for this long are considered stale. */
  staleAfterMs: number;
  /** Minimum RSSI to keep a device in the list. */
  minRssi: number;
  /** Distance +/- band derived from a typical +/- 3 dB RSSI deviation. */
  rssiToleranceDb: number;
  unit: "m" | "ft";
}
