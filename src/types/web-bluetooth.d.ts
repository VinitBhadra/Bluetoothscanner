/**
 * Ambient Web Bluetooth type declarations.
 *
 * TypeScript's bundled `lib.dom.d.ts` does not ship Web Bluetooth types at
 * all, so the whole API surface is declared here:
 *
 *  - The stable subset (`requestDevice`, GATT server, characteristics).
 *  - The experimental "Web Bluetooth Scanning" subset (`requestLEScan` and the
 *    `advertisementreceived` event), which is the only browser API that
 *    exposes the RSSI / TX power of *every* advertising device in range.
 *    Chrome & Edge gate it behind
 *    `chrome://flags/#enable-experimental-web-platform-features`.
 */

type BluetoothServiceUUID = number | string;
type BluetoothCharacteristicUUID = number | string;

interface BluetoothCharacteristicProperties {
  broadcast: boolean;
  read: boolean;
  writeWithoutResponse: boolean;
  write: boolean;
  notify: boolean;
  indicate: boolean;
  authenticatedSignedWrites: boolean;
  extendedProperties: boolean;
  notifyEncryptionRequired: boolean;
  indicateEncryptionRequired: boolean;
}

interface BluetoothRemoteGATTCharacteristic extends EventTarget {
  readonly service: BluetoothRemoteGATTService;
  readonly uuid: string;
  readonly properties: BluetoothCharacteristicProperties;
  /** Latest value, updated when a notification arrives. */
  readonly value?: DataView;
  readValue(): Promise<DataView>;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithResponse(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
  stopNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
}

interface BluetoothRemoteGATTService {
  readonly device: BluetoothDevice;
  readonly uuid: string;
  getCharacteristic(characteristic: BluetoothCharacteristicUUID): Promise<BluetoothRemoteGATTCharacteristic>;
  getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristic[]>;
}

interface BluetoothRemoteGATTServer {
  readonly connected: boolean;
  readonly device: BluetoothDevice;
  connect(): Promise<BluetoothRemoteGATTServer>;
  disconnect(): void;
  getPrimaryService(service: BluetoothServiceUUID): Promise<BluetoothRemoteGATTService>;
  getPrimaryServices(): Promise<BluetoothRemoteGATTService[]>;
}

interface BluetoothDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: BluetoothRemoteGATTServer;
}

interface BluetoothRequestDeviceFilter {
  name?: string;
  namePrefix?: string;
  services?: BluetoothServiceUUID[];
}

interface RequestDeviceOptions {
  filters?: BluetoothRequestDeviceFilter[];
  optionalServices?: BluetoothServiceUUID[];
  acceptAllDevices?: boolean;
}

interface BluetoothManufacturerDataFilterInit {
  companyIdentifier: number;
  dataPrefix?: BufferSource;
}

interface BluetoothLEScanFilterInit {
  name?: string;
  namePrefix?: string;
  services?: BluetoothServiceUUID[];
  manufacturerData?: BluetoothManufacturerDataFilterInit[];
  serviceData?: { uuid: BluetoothServiceUUID; dataPrefix?: BufferSource }[];
}

interface BluetoothLEScanOptions {
  filters?: BluetoothLEScanFilterInit[];
  acceptAllAdvertisements?: boolean;
  keepRepeatedDevices?: boolean;
}

interface BluetoothLEScan extends EventTarget {
  readonly filters: BluetoothLEScanFilterInit[];
  readonly acceptAllAdvertisements: boolean;
  readonly keepRepeatedDevices: boolean;
  readonly active: boolean;
  stop(): void;
}

interface BluetoothAdvertisingEvent extends Event {
  readonly device: BluetoothDevice;
  readonly name?: string;
  readonly uuids?: BluetoothServiceUUID[];
  readonly rssi?: number;
  readonly txPower?: number;
  readonly manufacturerData?: Map<number, DataView>;
  readonly serviceData?: Map<BluetoothServiceUUID, DataView>;
}

interface BluetoothEventMap {
  advertisementreceived: BluetoothAdvertisingEvent;
  gattserverdisconnected: Event;
}

interface Bluetooth extends EventTarget {
  getAvailability(): Promise<boolean>;
  requestDevice(options: RequestDeviceOptions): Promise<BluetoothDevice>;
  getDevices?(): Promise<BluetoothDevice[]>;
  /** Experimental: continuous advertisement scanning with RSSI. */
  requestLEScan?(options?: BluetoothLEScanOptions): Promise<BluetoothLEScan>;
  addEventListener<K extends keyof BluetoothEventMap>(
    type: K,
    listener: (this: Bluetooth, ev: BluetoothEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener<K extends keyof BluetoothEventMap>(
    type: K,
    listener: (this: Bluetooth, ev: BluetoothEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
}

interface Navigator {
  readonly bluetooth?: Bluetooth;
}
