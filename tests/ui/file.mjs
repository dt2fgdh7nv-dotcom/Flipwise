import { readFile } from "node:fs/promises";
import { assert, browser, check, finish, OUT } from "./lib.mjs";

// The single file must work by double-click, with no internet at all.
const offline = await browser.newContext({ viewport: { width: 900, height: 640 }, acceptDownloads: true });
await offline.route(/^https?:\/\//, (route) => route.abort());
const filePage = await offline.newPage();
const fileErrors = [];
filePage.on("pageerror", (e) => fileErrors.push(e.message));
await check("single HTML file works offline: 3D, photo and PDF download", async () => {
  await filePage.goto(new URL("../../dist/FlipWise.html", import.meta.url).href);
  await filePage.waitForSelector(".room-label", { timeout: 30000 });
  await filePage.waitForTimeout(900);
  await filePage.screenshot({ path: `${OUT}15-file.png` });
  await filePage.waitForFunction(() => window.__studio.detailed, null, { timeout: 60000 });
  await filePage.locator("#take-photo").click();
  await filePage.getByText(/Developing… [1-9]\d* pass/).waitFor({ timeout: 150000 });
  await filePage.locator("#close-photo").click({ timeout: 60000 });
  await filePage.getByRole("link", { name: "Client report" }).click();
  await filePage.waitForSelector(".pictures img");
  const [download] = await Promise.all([filePage.waitForEvent("download"), filePage.getByRole("button", { name: "Download PDF" }).click()]);
  assert.equal((await readFile(await download.path())).subarray(0, 4).toString(), "%PDF");
  assert.deepEqual(fileErrors, []);
});

await finish();
