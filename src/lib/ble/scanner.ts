import type { LogLevel, RawObservation, SourceKind } from "./types";

export interface ScanStatus {
  state: "idle" | "scanning" | "connecting" | "connected" | "error";
  mode: SourceKind;
  message?: string;
  startedAt?: number;
}

export interface GattInfo {
  connected: boolean;
  services: { uuid: string; name: string; characteristics: { uuid: string; properties: string }[] }[];
  deviceName: string | null;
  manufacturer: string | null;
  model: string | null;
  firmware: string | null;
  hardware: string | null;
  battery: number | null;
  txPower: number | null;
  supportsNotifications: boolean;
}

export interface ScannerEvents {
  onObservation?: (observation: RawObservation) => void;
  onStatus?: (status: ScanStatus) => void;
  onLog?: (level: LogLevel, message: string) => void;
  onGatt?: (info: GattInfo) => void;
}

const SERVICE_NAMES: Record<string, string> = {
  "1800": "Generic Access",
  "1801": "Generic Attribute",
  "1804": "Tx Power",
  "1808": "Immediate Alert",
  "1809": "Link Loss",
  "180a": "Device Information",
  "180d": "Heart Rate",
  "180f": "Battery",
  "1810": "Blood Pressure",
  "1816": "Body Composition",
  "181c": "Temperature",
  "181d": "Weight Scale",
  "feaa": "Eddystone",
};

/** The Bluetooth Base UUID suffix that every 16-bit UUID expands to. */
const BASE_UUID_SUFFIX = "00001000800000805f9b34fb";

/**
 * Shortens a 128-bit UUID to its 16-bit form when it sits in the Bluetooth
 * Base UUID range (e.g. "00002a19-0000-1000-8000-00805f9b34fb" -> "2A19").
 * Vendor-specific UUIDs keep their first 32 bits.
 */
function shortUuid(uuid: string): string {
  const hex = uuid.toLowerCase().replace(/-/g, "");
  if (!/^[0-9a-f]+$/.test(hex)) return uuid.toUpperCase();
  // A 128-bit Base UUID is 0000XXXX-0000-1000-8000-00805F9B34FB, so the
  // 16-bit value sits in hex characters 4-8.
  if (hex.length === 32 && hex.endsWith(BASE_UUID_SUFFIX)) {
    return hex.slice(4, 8).toUpperCase();
  }
  if (hex.length === 16) return hex.slice(0, 4).toUpperCase();
  return hex.slice(0, 8).toUpperCase();
}

function serviceName(uuid: string): string {
  const short = shortUuid(uuid).toLowerCase();
  return SERVICE_NAMES[short] ?? "Custom service";
}

/**
 * Wraps the Web Bluetooth API.
 *
 * Two transports are supported:
 *
 *  1. `requestLEScan()` - the experimental "Web Bluetooth Scanning" API.
 *     This is the only browser API that reports the RSSI and TX power of every
 *     advertising device in range, which is exactly what ranging needs.
 *
 *  2. `requestDevice()` - the stable API. The browser shows a device picker,
 *     we connect over GATT and poll the RSSI characteristic (0x2A19 in the
 *     Generic Access service) for a live link-strength reading.
 */
export class BleScanner {
  private events: ScannerEvents = {};
  private scan: BluetoothLEScan | null = null;
  private scanListener: ((event: BluetoothAdvertisingEvent) => void) | null = null;
  private connectedDevice: BluetoothDevice | null = null;
  private rssiCharacteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private rssiPollTimer: ReturnType<typeof setInterval> | null = null;
  private valueListener: ((event: Event) => void) | null = null;
  private status: ScanStatus = { state: "idle", mode: "scan" };

  constructor(events: ScannerEvents = {}) {
    this.events = events;
  }

  setEvents(events: ScannerEvents) {
    this.events = events;
  }

  private log(level: LogLevel, message: string) {
    this.events.onLog?.(level, message);
  }

  private setStatus(next: Partial<ScanStatus>) {
    this.status = { ...this.status, ...next };
    this.events.onStatus?.(this.status);
  }

  // ---------------------------------------------------------------- capability

  static isSupported(): boolean {
    return typeof navigator !== "undefined" && "bluetooth" in navigator && !!navigator.bluetooth;
  }

  static isSecure(): boolean {
    return typeof window !== "undefined" && window.isSecureContext;
  }

  static hasExperimentalScan(): boolean {
    return (
      typeof navigator !== "undefined" &&
      !!navigator.bluetooth &&
      typeof navigator.bluetooth.requestLEScan === "function"
    );
  }

  static async isAvailable(): Promise<boolean> {
    if (!BleScanner.isSupported()) return false;
    try {
      return await navigator.bluetooth!.getAvailability();
    } catch {
      return false;
    }
  }

  /** Previously granted devices (Chrome 85+, behind a flag on some platforms). */
  static async getKnownDevices(): Promise<BluetoothDevice[]> {
    if (!BleScanner.isSupported() || !navigator.bluetooth!.getDevices) return [];
    try {
      return await navigator.bluetooth!.getDevices();
    } catch {
      return [];
    }
  }

  // ------------------------------------------------------------- transport #1

  /**
   * Starts the experimental continuous advertisement scan. Resolves with the
   * number of advertisements received so far (the caller keeps the stream).
   */
  async startContinuousScan(options: { namePrefix?: string } = {}): Promise<void> {
    if (!BleScanner.isSupported()) {
      throw new Error("Web Bluetooth is not available in this browser.");
    }
    if (!window.isSecureContext) {
      throw new Error("Web Bluetooth requires a secure context (https:// or localhost).");
    }
    const bluetooth = navigator.bluetooth!;
    if (typeof bluetooth.requestLEScan !== "function") {
      throw new Error(
        "The continuous scan API is unavailable. Enable chrome://flags/#enable-experimental-web-platform-features and restart the browser.",
      );
    }

    const scanOptions: BluetoothLEScanOptions = { keepRepeatedDevices: true };
    if (options.namePrefix && options.namePrefix.trim().length > 0) {
      scanOptions.filters = [{ namePrefix: options.namePrefix.trim() }];
    } else {
      scanOptions.acceptAllAdvertisements = true;
    }

    this.setStatus({ state: "scanning", mode: "scan", message: "Scanning for advertisements…" });
    this.log("info", "Requesting Bluetooth scan permission…");

    const scan = await bluetooth.requestLEScan!(scanOptions);
    this.scan = scan;

    this.scanListener = (event: BluetoothAdvertisingEvent) => {
      const device = event.device;
      const name = event.name || device?.name || "Unnamed device";
      const uuids = event.uuids ? Array.from(event.uuids).map((u) => String(u)) : [];
      const manufacturerIds = event.manufacturerData
        ? Array.from(event.manufacturerData.keys())
        : [];
      this.events.onObservation?.({
        id: device?.id ?? `${name}-${Math.random().toString(16).slice(2)}`,
        name,
        rssi: typeof event.rssi === "number" ? event.rssi : -100,
        txPower: typeof event.txPower === "number" ? event.txPower : null,
        uuids,
        manufacturerIds,
        source: "scan",
      });
    };

    bluetooth.addEventListener("advertisementreceived", this.scanListener);
    this.log("success", "Scan started - listening for BLE advertisements.");
  }

  // ------------------------------------------------------------- transport #2

  /**
   * Stable-API fallback: show the browser device picker, connect over GATT and
   * read the RSSI characteristic (0x2A19 in the Generic Access service).
   */
  async pickAndConnect(options: { namePrefix?: string } = {}): Promise<BluetoothDevice> {
    if (!BleScanner.isSupported()) {
      throw new Error("Web Bluetooth is not available in this browser.");
    }
    if (!window.isSecureContext) {
      throw new Error("Web Bluetooth requires a secure context (https:// or localhost).");
    }

    this.setStatus({ state: "connecting", mode: "gatt", message: "Waiting for device…" });
    this.log("info", "Opening the device picker…");

    const filter = options.namePrefix?.trim();
    const request: RequestDeviceOptions = filter
      ? { filters: [{ namePrefix: filter }], optionalServices: ["battery_service", "device_information"] }
      : { acceptAllDevices: true, optionalServices: ["battery_service", "device_information"] };

    const device = await navigator.bluetooth!.requestDevice(request);
    this.connectedDevice = device;
    await this.openGatt(device);
    return device;
  }

  /** Reconnect to a device that was previously granted to this origin. */
  async reconnect(device: BluetoothDevice): Promise<void> {
    this.connectedDevice = device;
    await this.openGatt(device);
  }

  private async openGatt(device: BluetoothDevice): Promise<void> {
    this.setStatus({ state: "connecting", mode: "gatt", message: "Connecting…" });
    this.log("info", `Connecting to ${device.name || "device"}…`);

    const gatt = device.gatt!;
    const connected = await gatt.connect();
    // `connect()` resolves with the GATT server. Some implementations (and
    // polyfills) resolve with a thin wrapper instead, so fall back to the
    // server that lives on the device when the resolved value is incomplete.
    const server =
      typeof connected?.getPrimaryServices === "function"
        ? connected
        : (gatt as unknown as BluetoothRemoteGATTServer);

    device.addEventListener("gattserverdisconnected", () => {
      this.log("warn", "Device disconnected.");
      this.setStatus({ state: "idle", mode: "gatt", message: "Disconnected" });
      this.rssiCharacteristic = null;
      this.clearRssiPoll();
    });

    this.log("success", `Connected to ${device.name || "Unnamed device"}.`);

    const info: GattInfo = {
      connected: true,
      services: [],
      deviceName: device.name ?? null,
      manufacturer: null,
      model: null,
      firmware: null,
      hardware: null,
      battery: null,
      txPower: null,
      supportsNotifications: false,
    };

    const services = await server.getPrimaryServices();
    for (const service of services) {
      const characteristics = await service.getCharacteristics().catch(() => [] as BluetoothRemoteGATTCharacteristic[]);
      info.services.push({
        uuid: shortUuid(service.uuid),
        name: serviceName(service.uuid),
        characteristics: characteristics.map((c) => ({
          uuid: shortUuid(c.uuid),
          properties: Object.entries(c.properties)
            .filter(([, v]) => v)
            .map(([k]) => k)
            .join(", "),
        })),
      });

      for (const characteristic of characteristics) {
        const uuid = shortUuid(characteristic.uuid).toLowerCase();

        // RSSI lives in the Generic Access service (0x1800). The very same
        // 16-bit UUID means "Battery Level" inside the Battery service.
        if (uuid === "2a19" && shortUuid(service.uuid).toLowerCase() === "1800") {
          this.rssiCharacteristic = characteristic;
        }
        if (uuid === "2a19" && shortUuid(service.uuid).toLowerCase() === "180f") {
          info.battery = await this.readBattery(characteristic);
        }
        if (uuid === "2a00") {
          info.deviceName = await this.readString(characteristic, info.deviceName);
        }
        if (uuid === "2a29") {
          info.manufacturer = await this.readString(characteristic, null);
        }
        if (uuid === "2a24") {
          info.model = await this.readString(characteristic, null);
        }
        if (uuid === "2a26") {
          info.firmware = await this.readString(characteristic, null);
        }
        if (uuid === "2a27") {
          info.hardware = await this.readString(characteristic, null);
        }
        if (uuid === "2a07") {
          const value = await characteristic.readValue().catch(() => null);
          if (value && value.byteLength) info.txPower = value.getInt8(0);
        }
      }
    }

    this.events.onGatt?.(info);
    this.setStatus({ state: "connected", mode: "gatt", message: "Connected" });

    if (this.rssiCharacteristic) {
      const characteristic = this.rssiCharacteristic;
      if (characteristic.properties.notify || characteristic.properties.indicate) {
        info.supportsNotifications = true;
        this.valueListener = (event: Event) => {
          const target = event.target as BluetoothRemoteGATTCharacteristic;
          const value = target.value;
          if (!value || !value.byteLength) return;
          this.pushRssi(value.getInt8(0), device);
        };
        characteristic.addEventListener("characteristicvaluechanged", this.valueListener);
        await characteristic.startNotifications();
        this.log("success", "Subscribed to RSSI notifications (0x2A19).");
        await this.readRssiOnce(characteristic, device);
      } else {
        this.log("info", "RSSI characteristic is read-only - polling every second.");
        this.startRssiPoll(characteristic, device);
      }
    } else {
      this.log(
        "warn",
        "This device does not expose the RSSI characteristic (0x2A19 in Generic Access). Use the continuous scan mode for live ranging.",
      );
    }
  }

  private async readRssiOnce(
    characteristic: BluetoothRemoteGATTCharacteristic,
    device: BluetoothDevice,
  ) {
    const value = await characteristic.readValue().catch(() => null);
    if (value && value.byteLength) this.pushRssi(value.getInt8(0), device);
  }

  private startRssiPoll(characteristic: BluetoothRemoteGATTCharacteristic, device: BluetoothDevice) {
    this.clearRssiPoll();
    this.rssiPollTimer = setInterval(() => {
      void this.readRssiOnce(characteristic, device);
    }, 1000);
  }

  private clearRssiPoll() {
    if (this.rssiPollTimer) {
      clearInterval(this.rssiPollTimer);
      this.rssiPollTimer = null;
    }
  }

  private pushRssi(rssi: number, device: BluetoothDevice) {
    this.events.onObservation?.({
      id: device.id,
      name: device.name || "Unnamed device",
      rssi,
      txPower: null,
      uuids: [],
      manufacturerIds: [],
      source: "gatt",
    });
  }

  private async readBattery(characteristic: BluetoothRemoteGATTCharacteristic): Promise<number | null> {
    try {
      const value = await characteristic.readValue();
      if (value.byteLength) return value.getUint8(0);
    } catch {
      /* battery may be encrypted or absent */
    }
    return null;
  }

  private async readString(
    characteristic: BluetoothRemoteGATTCharacteristic,
    fallback: string | null,
  ): Promise<string | null> {
    try {
      const value = await characteristic.readValue();
      const text = new TextDecoder().decode(value.buffer).replace(/\0+$/, "").trim();
      return text.length ? text : fallback;
    } catch {
      return fallback;
    }
  }

  // ------------------------------------------------------------------- teardown

  async stop(): Promise<void> {
    this.clearRssiPoll();
    if (this.rssiCharacteristic && this.valueListener) {
      try {
        this.rssiCharacteristic.removeEventListener(
          "characteristicvaluechanged",
          this.valueListener,
        );
        await this.rssiCharacteristic.stopNotifications();
      } catch {
        /* ignore */
      }
      this.rssiCharacteristic = null;
      this.valueListener = null;
    }
    if (this.scan && this.scanListener) {
      try {
        navigator.bluetooth?.removeEventListener("advertisementreceived", this.scanListener);
        this.scan.stop();
      } catch {
        /* ignore */
      }
      this.scan = null;
      this.scanListener = null;
      this.log("info", "Scan stopped.");
    }
    if (this.connectedDevice?.gatt?.connected) {
      try {
        this.connectedDevice.gatt.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.connectedDevice = null;
    this.setStatus({ state: "idle", message: undefined, startedAt: undefined });
  }
}
