import type { ScannerSettings } from "./types";

/**
 * Log-distance path-loss model.
 *
 *   RSSI(d) = RSSI(1m) - 10 * n * log10(d / 1m)
 *   =>  d   = 1m * 10 ^ ((RSSI(1m) - RSSI) / (10 * n))
 *
 * `n` is the path-loss exponent: 2.0 for a clear line of sight, 2.5-4.0 for
 * typical indoor/office environments.
 */
export function rssiToDistance(
  rssi: number,
  refRssiAt1m: number,
  pathLoss: number,
  maxDistance = 100,
): number {
  if (!Number.isFinite(rssi) || !Number.isFinite(refRssiAt1m)) return 0;
  const n = Math.max(1.2, pathLoss);
  const d = Math.pow(10, (refRssiAt1m - rssi) / (10 * n));
  if (!Number.isFinite(d)) return maxDistance;
  return Math.min(maxDistance, Math.max(0.05, d));
}

/** Reference RSSI at 1 m implied by a measurement taken at `distance` metres. */
export function calibrateRefRssi(
  rssi: number,
  distance: number,
  pathLoss: number,
): number {
  const n = Math.max(1.2, pathLoss);
  return rssi + 10 * n * Math.log10(Math.max(0.1, distance));
}

/** Exponential moving average, used to tame noisy RSSI samples. */
export function ema(previous: number | null, next: number, alpha: number): number {
  if (previous === null) return next;
  const a = Math.min(1, Math.max(0.01, alpha));
  return previous * (1 - a) + next * a;
}

export interface Quality {
  score: number;
  label: string;
}

/** Maps an RSSI to a 0-100 quality score and a human readable bucket. */
export function signalQuality(rssi: number): Quality {
  const score = Math.round(Math.min(100, Math.max(0, ((rssi + 100) / 70) * 100)));
  let label = "Poor";
  if (rssi >= -50) label = "Excellent";
  else if (rssi >= -62) label = "Good";
  else if (rssi >= -72) label = "Fair";
  else if (rssi >= -82) label = "Weak";
  else if (rssi >= -92) label = "Very weak";
  return { score, label };
}

/** Distance band for a given RSSI deviation (in dB) around the estimate. */
export function distanceBand(
  rssi: number,
  refRssiAt1m: number,
  pathLoss: number,
  toleranceDb: number,
): { low: number; high: number } {
  const n = Math.max(1.2, pathLoss);
  const low = rssiToDistance(rssi + toleranceDb, refRssiAt1m, n);
  const high = rssiToDistance(rssi - toleranceDb, refRssiAt1m, n);
  return { low, high };
}

export function formatDistance(meters: number | null, unit: "m" | "ft"): string {
  if (meters === null || !Number.isFinite(meters)) return "--";
  if (unit === "ft") {
    const feet = meters * 3.28084;
    if (feet < 10) return `${feet.toFixed(1)} ft`;
    if (feet < 1000) return `${Math.round(feet)} ft`;
    return `${(feet / 5280).toFixed(2)} mi`;
  }
  if (meters < 1) return `${Math.round(meters * 100)} cm`;
  if (meters < 10) return `${meters.toFixed(2)} m`;
  if (meters < 100) return `${meters.toFixed(1)} m`;
  return `${Math.round(meters)} m`;
}

export function formatDistanceValue(meters: number | null, unit: "m" | "ft"): string {
  if (meters === null || !Number.isFinite(meters)) return "--";
  if (unit === "ft") {
    const feet = meters * 3.28084;
    if (feet < 10) return feet.toFixed(1);
    if (feet < 1000) return Math.round(feet).toString();
    return (feet / 5280).toFixed(2);
  }
  if (meters < 1) return (meters * 100).toFixed(0);
  if (meters < 10) return meters.toFixed(2);
  if (meters < 100) return meters.toFixed(1);
  return Math.round(meters).toString();
}

export function unitSuffix(unit: "m" | "ft"): string {
  return unit === "ft" ? "ft" : "m";
}

/**
 * Converts an advertised TX power into the equivalent expected RSSI at 1 m.
 *
 * BLE advertisements carry two different things under the "TX power" AD type:
 *
 *  - **Negative values** follow the iBeacon/beacon convention, where the field
 *    holds the *calibrated* RSSI measured at 1 m (e.g. -59). This can be used
 *    directly as the reference.
 *  - **Non-negative values** are the raw radio transmit power in dBm (e.g. 4 for
 *    a 2.5 mW radio). That is NOT an RSSI, so it is converted with the
 *    empirical rule "4 dBm Tx power ~ -59 dBm RSSI at 1 m" (P - 63).
 */
export function referenceRssiFromTxPower(txPower: number): number | null {
  if (!Number.isFinite(txPower)) return null;
  if (txPower < 0) {
    // Calibrated power at 1 m - only trust it when it looks like a real RSSI.
    return txPower > -100 ? txPower : null;
  }
  if (txPower <= 20) return txPower - 63;
  return null;
}

/** Picks the best reference RSSI @1 m for a device. */
export function referenceRssi(
  device: { txPower: number | null; calibration: { refRssi: number } | null },
  settings: ScannerSettings,
): number {
  if (device.calibration) return device.calibration.refRssi;
  if (device.txPower !== null) {
    const derived = referenceRssiFromTxPower(device.txPower);
    if (derived !== null) return derived;
  }
  return settings.refRssiAt1m;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  if (diff < 1000) return "just now";
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}

export function shortId(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, "");
  return clean.length > 8 ? clean.slice(0, 8).toUpperCase() : clean.toUpperCase();
}
