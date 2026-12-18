import { chromium } from "playwright";

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });

page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`CONSOLE: ${msg.text()}`);
});
page.on("pageerror", (err) => errors.push(`PAGEERROR: ${err.message}`));

await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
await page.waitForTimeout(800);

console.log("TITLE:", await page.title());
await page.screenshot({ path: "shots/shot-1-initial.png" });
console.log("Empty state visible:", await page.getByText("No BLE devices yet").isVisible());

await page.getByRole("button", { name: /demo mode/i }).click();
await page.waitForTimeout(3500);
await page.screenshot({ path: "shots/shot-2-demo.png" });

const rows = await page.locator("tbody tr").count();
console.log("Device rows after demo:", rows);

const bodyText = await page.locator("body").innerText();
console.log("Shows dBm:", /dBm/.test(bodyText));
console.log("Shows 'devices in range':", /devices? in range/i.test(bodyText));

await page.locator("tbody tr").first().click();
await page.waitForTimeout(1500);
await page.screenshot({ path: "shots/shot-3-selected.png" });

const detailText = await page.locator("body").innerText();
console.log("Detail shows 'Estimated distance':", /estimated distance/i.test(detailText));
console.log("Detail shows 'Signal history':", /signal history/i.test(detailText));
console.log("Detail shows 'Calibration':", /calibration/i.test(detailText));

const chartPaths = await page.locator('svg path[stroke*="url(#rssiStroke)"]').count();
console.log("Chart line rendered:", chartPaths > 0);

await page.getByRole("columnheader", { name: /Signal/ }).getByRole("button").click();
await page.waitForTimeout(400);
console.log("Sort by signal ok");

await page.getByPlaceholder(/filter by name/i).fill("nordic");
await page.waitForTimeout(500);
const filtered = await page.locator("tbody tr").count();
console.log("Rows after search 'nordic':", filtered);
await page.getByPlaceholder(/filter by name/i).fill("");
await page.waitForTimeout(400);

const slider = page.locator('input[type="range"]').first();
await slider.fill("3.4");
await page.waitForTimeout(600);
console.log("Path-loss slider applied");

const calibInput = page.locator('input[type="number"]').first();
await calibInput.fill("2.5");
await page.getByRole("button", { name: /^calibrate$/i }).click();
await page.waitForTimeout(600);
const afterCalib = await page.locator("body").innerText();
console.log("Calibrated badge shown:", /calibrated/i.test(afterCalib));
await page.screenshot({ path: "shots/shot-4-calibrated.png" });

const downloadPromise = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
await page.getByRole("button", { name: /export csv/i }).click();
const download = await downloadPromise;
console.log("CSV download:", download ? download.suggestedFilename() : "FAILED");

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(700);
await page.screenshot({ path: "shots/shot-5-mobile.png" });

await page.setViewportSize({ width: 1440, height: 1000 });
await page.getByRole("button", { name: /stop demo/i }).click();
await page.waitForTimeout(500);

console.log("\n=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");

await browser.close();
