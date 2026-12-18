import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const mock = readFileSync(new URL("./test-gatt-mock.mjs", import.meta.url), "utf8");
const MOCK_GATT = mock.split("const MOCK_GATT = `")[1].split("`;\n")[0];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("console", (m) => console.log(`[${m.type()}]`, m.text()));
page.on("pageerror", (e) => console.log("[pageerror]", e.message));

await page.addInitScript(MOCK_GATT);
await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
await page.getByRole("button", { name: /connect device/i }).click();
await page.waitForTimeout(2000);

const logPanel = await page.locator("text=ACTIVITY LOG").locator("xpath=../..").innerText();
console.log("--- ACTIVITY LOG ---");
console.log(logPanel);

const statusCard = await page.locator("text=SCANNER").locator("xpath=../..").innerText();
console.log("--- STATUS CARD ---");
console.log(statusCard);

await browser.close();
