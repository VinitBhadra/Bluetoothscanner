import { chromium } from "playwright";

/**
 * Mocks the Web Bluetooth API so the REAL scan + GATT code paths in the app
 * can be exercised (headless Chromium ships no Bluetooth radio).
 */

const MOCK_SCAN = `
  const listeners = new Set();
  const mockDevices = [
    { id: 'AA:BB:CC:00:01', name: 'Mock Beacon A', rssi: -58, txPower: -59, uuids: ['feaa'] },
    { id: 'AA:BB:CC:00:02', name: 'Mock Buds', rssi: -74, txPower: 4, uuids: ['180f'] },
    { id: 'AA:BB:CC:00:03', name: 'Mock Tracker', rssi: -86, txPower: -60, uuids: ['180f', '180a'] },
  ];
  let tick = 0;
  const bluetooth = {
    getAvailability: async () => true,
    requestLEScan: async (options) => {
      window.__scanOptions = JSON.parse(JSON.stringify(options));
      window.__scanActive = true;
      const timer = setInterval(() => {
        tick += 1;
        for (const d of mockDevices) {
          const evt = new Event('advertisementreceived');
          evt.device = { id: d.id, name: d.name };
          evt.name = d.name;
          evt.rssi = d.rssi + Math.round(Math.sin(tick / 2) * 3);
          evt.txPower = d.txPower;
          evt.uuids = d.uuids;
          evt.manufacturerData = new Map([[0x004c, new DataView(new ArrayBuffer(0))]]);
          evt.serviceData = new Map();
          listeners.forEach((fn) => fn(evt));
        }
      }, 600);
      return {
        active: true,
        acceptAllAdvertisements: !!options.acceptAllAdvertisements,
        keepRepeatedDevices: !!options.keepRepeatedDevices,
        filters: options.filters || [],
        stop: () => { clearInterval(timer); window.__scanActive = false; },
      };
    },
    requestDevice: async (options) => {
      window.__requestDeviceOptions = JSON.parse(JSON.stringify(options));
      throw new Error('picker-mock');
    },
    addEventListener: (type, fn) => { if (type === 'advertisementreceived') listeners.add(fn); },
    removeEventListener: (type, fn) => { listeners.delete(fn); },
  };
  Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
`;

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("console", (m) => { if (m.type() === "error") errors.push(`CONSOLE: ${m.text()}`); });
page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));

await page.addInitScript(MOCK_SCAN);
await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
await page.waitForTimeout(600);

// --- capability detection -------------------------------------------------
const supportText = await page.locator("body").innerText();
console.log("Detects Web Bluetooth:", /Web Bluetooth ✓/.test(supportText));
console.log("Detects live scan API:", /Live scan ✓/.test(supportText));

// --- start the real scan path ---------------------------------------------
await page.getByRole("button", { name: /scan devices/i }).click();
await page.waitForTimeout(2600);
await page.screenshot({ path: "shots/shot-6-real-scan.png" });

const scanOptions = await page.evaluate(() => window.__scanOptions);
console.log("requestLEScan options:", JSON.stringify(scanOptions));
console.log("Scan active:", await page.evaluate(() => window.__scanActive));

const rows = await page.locator("tbody tr").count();
console.log("Rows from real scan path:", rows);

const text = await page.locator("body").innerText();
console.log("Mock Beacon A listed:", /Mock Beacon A/.test(text));
console.log("Mock Tracker listed:", /Mock Tracker/.test(text));
console.log("Scanning status shown:", /Scanning/.test(text));
console.log("Source badge = Scan:", /Scan/.test(text));

// Verify distance values are sane (not clamped at 100 m)
const distanceCells = await page.locator("tbody tr td:nth-child(3)").allInnerTexts();
console.log("Distance column values:", distanceCells.map((v) => v.replace(/\s+/g, " ").trim()));

// --- select a device from the real scan ----------------------------------
await page.locator("tbody tr").first().click();
await page.waitForTimeout(1200);
const detail = await page.locator("body").innerText();
console.log("Detail shows TX power for beacon:", /Advertised TX/i.test(detail));
console.log("Detail chart drew history:", (await page.locator('svg path[stroke*="url(#rssiStroke)"]').count()) > 0);

// --- stop the scan --------------------------------------------------------
await page.getByRole("button", { name: /^stop$/i }).click();
await page.waitForTimeout(600);
console.log("Scan stopped:", await page.evaluate(() => window.__scanActive === false));

console.log("\n=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");
await browser.close();
