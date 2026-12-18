import { chromium } from "playwright";

/** Mocks the stable Web Bluetooth API (device picker + GATT server). */
const MOCK_GATT = `
  function makeCharacteristic(uuid, props, bytes) {
    return {
      uuid: uuid,
      properties: props,
      value: new DataView(new Uint8Array(bytes).buffer),
      readValue: async () => new DataView(new Uint8Array(bytes).buffer),
      startNotifications: async function () { window.__notified = true; return this; },
      stopNotifications: async function () { return this; },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  }

  const gapService = {
    uuid: '00001800-0000-1000-8000-00805f9b34fb',
    device: { id: 'x' },
    getCharacteristics: async () => [
      makeCharacteristic('00002a00-0000-1000-8000-00805f9b34fb', { read: true }, [65, 66]),
      makeCharacteristic('00002a19-0000-1000-8000-00805f9b34fb', { read: true, notify: true }, [0xd8]),
    ],
    getCharacteristic: async () => makeCharacteristic('00002a19-0000-1000-8000-00805f9b34fb', { read: true }, [0xd8]),
  };
  const batteryService = {
    uuid: '0000180f-0000-1000-8000-00805f9b34fb',
    device: { id: 'x' },
    getCharacteristics: async () => [
      makeCharacteristic('00002a19-0000-1000-8000-00805f9b34fb', { read: true, notify: true }, [77]),
    ],
  };
  const devInfoService = {
    uuid: '0000180a-0000-1000-8000-00805f9b34fb',
    device: { id: 'x' },
    getCharacteristics: async () => [
      makeCharacteristic('00002a29-0000-1000-8000-00805f9b34fb', { read: true }, [65, 99, 109, 101]),
      makeCharacteristic('00002a26-0000-1000-8000-8000-00805f9b34fb', { read: true }, [49, 46, 48]),
    ],
  };

  const device = {
    id: 'gatt-device-1',
    name: 'Mock GATT Sensor',
    gatt: {
      connected: true,
      connect: async function () { return this; },
      disconnect: () => { window.__disconnected = true; },
      getPrimaryServices: async () => [gapService, batteryService, devInfoService],
      getPrimaryService: async () => gapService,
    },
    addEventListener: () => {},
  };

  const bluetooth = {
    getAvailability: async () => true,
    requestDevice: async (options) => { window.__requestDeviceOptions = JSON.parse(JSON.stringify(options)); return device; },
    requestLEScan: undefined,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
`;

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("console", (m) => { if (m.type() === "error") errors.push(`CONSOLE: ${m.text()}`); });
page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));

await page.addInitScript(MOCK_GATT);
await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
await page.waitForTimeout(500);

await page.getByRole("button", { name: /connect device/i }).click();
await page.waitForTimeout(1500);
await page.screenshot({ path: "shots/shot-7-gatt.png" });

const text = await page.locator("body").innerText();
console.log("Connected device listed:", /Mock GATT Sensor/.test(text));
console.log("Connected badge:", /Connected/.test(text));
console.log("Status shows Connected:", /Connected/.test(text));

const options = await page.evaluate(() => window.__requestDeviceOptions);
console.log("requestDevice options:", JSON.stringify(options));

const rows = await page.locator("tbody tr").count();
console.log("Rows:", rows);

const distanceCell = await page.locator("tbody tr td:nth-child(3)").first().innerText();
console.log("Distance cell (from RSSI -40):", distanceCell.replace(/\s+/g, " ").trim());

const detail = await page.locator("body").innerText();
console.log("Detail shows battery 77%:", /77%/.test(detail));
console.log("Detail shows manufacturer 'Acme':", /Acme/.test(detail));
console.log("Notifications subscribed:", await page.evaluate(() => window.__notified === true));

// GATT tree toggle
const gattToggle = page.getByRole("button", { name: /GATT services/i });
if (await gattToggle.count()) {
  await gattToggle.click();
  await page.waitForTimeout(400);
  console.log("GATT tree lists Battery service:", /Battery/.test(await page.locator("body").innerText()));
}

// Disconnect
const disconnectBtn = page.getByRole("button", { name: /^disconnect$/i });
if (await disconnectBtn.count()) {
  await disconnectBtn.click();
  await page.waitForTimeout(500);
  console.log("Disconnect called:", await page.evaluate(() => window.__disconnected === true));
}

console.log("\n=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");
await browser.close();
