import type { RawObservation } from "./types";

interface DemoDevice {
  id: string;
  name: string;
  /** Distance from the "laptop" in metres. */
  distance: number;
  /** Drift speed in m/s. */
  speed: number;
  /** Reference RSSI at 1 m used to synthesise the signal. */
  refRssi: number;
  /**
   * Value advertised in the TX power AD field. Beacons publish a negative
   * "calibrated power" (RSSI @ 1 m); other devices publish the raw radio
   * transmit power in dBm.
   */
  txPower: number;
  uuids: string[];
  manufacturerIds: number[];
  phase: number;
  wander: number;
}

const TEMPLATE: Omit<DemoDevice, "id" | "phase" | "wander">[] = [
  {
    name: "Nordic_Blinky",
    distance: 1.8,
    speed: 0.12,
    refRssi: -56,
    txPower: -59,
    uuids: ["180f", "feaa"],
    manufacturerIds: [0x0059],
  },
  {
    name: "Galaxy Buds3",
    distance: 4.5,
    speed: 0.05,
    refRssi: -60,
    txPower: 4,
    uuids: ["110b", "180f"],
    manufacturerIds: [0x0075],
  },
  {
    name: "Tile Tracker",
    distance: 7.2,
    speed: 0.22,
    refRssi: -59,
    txPower: -60,
    uuids: ["180f"],
    manufacturerIds: [0x0050],
  },
  {
    name: "Beacon-9F2A",
    distance: 12.5,
    speed: 0.03,
    refRssi: -59,
    txPower: -59,
    uuids: ["feaa"],
    manufacturerIds: [0x004c],
  },
  {
    name: "Xiaomi Band 8",
    distance: 2.4,
    speed: 0.15,
    refRssi: -58,
    txPower: 0,
    uuids: ["1812", "180f"],
    manufacturerIds: [0x0157],
  },
  {
    name: "ESP32-AirTag",
    distance: 15,
    speed: 0.01,
    refRssi: -60,
    txPower: -62,
    uuids: ["180f", "180a"],
    manufacturerIds: [0x0483],
  },
];

/**
 * Produces a realistic stream of advertisement observations so the ranging UI
 * can be explored on machines without a BLE radio (or without the experimental
 * scanning flag enabled). Signal strength follows the same log-distance model
 * the real scanner uses, plus gaussian-ish noise.
 */
export class DemoScanner {
  private devices: DemoDevice[];
  private timer: ReturnType<typeof setInterval> | null = null;
  private tick = 0;

  constructor() {
    this.devices = TEMPLATE.map((t, index) => ({
      ...t,
      id: `demo-${index}-${Math.random().toString(16).slice(2, 8)}`,
      phase: Math.random() * Math.PI * 2,
      wander: 0,
    }));
  }

  start(onObservation: (observation: RawObservation) => void, intervalMs = 900) {
    this.stop();
    this.tick = 0;
    this.timer = setInterval(() => {
      this.tick += 1;
      for (const device of this.devices) {
        // Gentle random walk plus a slow orbital drift.
        device.wander += (Math.random() - 0.5) * 0.08;
        device.wander *= 0.94;
        const drift = Math.sin(this.tick / 14 + device.phase) * device.speed * 0.6;
        device.distance = Math.max(
          0.4,
          Math.min(40, device.distance + drift + device.wander),
        );

        const pathLoss = 2.6;
        const ideal =
          device.refRssi - 10 * pathLoss * Math.log10(Math.max(0.3, device.distance));
        const noise = (Math.random() - 0.5) * 6;
        const rssi = Math.round(Math.max(-99, Math.min(-30, ideal + noise)));

        onObservation({
          id: device.id,
          name: device.name,
          rssi,
          txPower: device.txPower,
          uuids: device.uuids,
          manufacturerIds: device.manufacturerIds,
          source: "demo",
        });
      }
    }, intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
