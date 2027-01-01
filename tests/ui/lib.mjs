// Shared by the browser tests: serves the built app, opens it in Chromium and collects results.
import strict from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { serve } from "../../scripts/serve.mjs";

/** Node's own assert.ok can hang for minutes while it composes a message from the source file. */
export const assert = { equal: strict.equal, notEqual: strict.notEqual, deepEqual: strict.deepEqual, match: strict.match, ok(value, message = "not as expected") { if (!value) throw new Error(message); } };
export const OUT = new URL("../../test-output/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const server = await serve(0, "dist/web/");
export const base = `http://localhost:${server.address().port}/`;
export const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

// Stand-in for claude.ai so the AI and download buttons can be exercised. It is only used by this test.
function fakeClaude() {
  window.__calls = [];
  window.claude_search = (input) => ({
    prices: input.split("\n").filter((l) => /^[a-z_.]+\|[a-z]+ \|/.test(l)).slice(0, 3).map((l, i) => {
      return { id: l.split(" | ")[0], price: Math.round(parseFloat(l.split("current estimate ")[1]) * 1.2), url: i === 2 ? "" : `https://example.com/p${i}`, source: "TEST shop" };
    }),
    asIsPerM2: 6100, renovatedPerM2: 7300, period: "TEST 2026", note: "TEST note.", sources: [{ url: "https://example.com/m", title: "TEST review" }],
  });
  const sample = async (input, options = {}) => {
    window.__calls.push({ input, webSearch: !!options.webSearch, tools: options.tools?.map((t) => t.name) });
    if (options.webSearch) return { text: "TEST market answer.", sources: [{ url: "https://example.com/a", title: "Example source" }, { url: "javascript:alert(1)", title: "bad" }] };
    const result = options.tools?.find((t) => t.name === "set_renovation").execute({ room: "kitchen", package: "kitchen", tier: "premium" }, {});
    const text = `TEST reply. Profit is now ${result.profitAfterTax}.`;
    options.onText?.({ text, delta: text });
    return { text };
  };
  sample.json = async (input, options = {}) => {
    window.__calls.push({ input, webSearch: !!options.webSearch, image: options.images ? { type: options.images.type, size: options.images.size } : null });
    if (options.webSearch) return window.claude_search(input);
    if (options.images) return { roomType: "kitchen", summary: "TEST photo summary.", issues: ["worn worktop"], dated: ["brown veneer fronts"], picks: [{ package: "refresh", why: "Fronts are sound." }, { package: "sauna", why: "wrong room, must be dropped" }], confidence: "medium" };
    return { headline: "TEST headline.", picks: [{ room: "living", package: "floor", verdict: "do", tier: "mid", why: "Cheap and visible.", confidence: "high" }, { room: "nope", package: "floor", verdict: "do", why: "bad id" }], assumptions: ["TEST assumption"] };
  };
  sample.limits = async () => ({ tools: { maxCount: 8 }, images: { maxCount: 1 }, webSearch: { maxSearches: 3 } });
  const downloads = { save: async ({ filename, data }) => { window.__saved = { filename, bytes: Array.from(new Uint8Array(await data.arrayBuffer())) }; return { status: "saved" }; } };
  window.claude = { use: async (name) => ({ sample, downloads })[name] || null };
}

export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

/** Open the app. `before(page, context)` runs before anything loads. */
export async function open({ claude = false, hash = "", before, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  // Only the typefaces come from elsewhere, and the app must not depend on them.
  await context.route(/^https:\/\//, (route) => route.fulfill({ body: "", contentType: "text/css" }));
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (claude) await page.addInitScript(fakeClaude);
  await before?.(page, context);
  await page.goto(base + hash);
  return { page, errors, context };
}

/** Waits until everything has been downloaded, built and drawn. */
export async function settled(page) {
  await page.waitForTimeout(200); // the page passes changes on to the 3D view a moment after a click
  await page.waitForFunction(() => window.__studio?.detailed && __studio.container && (__studio.before || __studio.after) && !__studio.frame && !__studio.busy, null, { timeout: 60000 });
}
export const kpi = (page, label) => page.locator(".stat", { has: page.locator(".stat-label", { hasText: label }) }).locator(".stat-value").first();
export const saved = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flipwise.demo.v1")); return s.projects.find((p) => p.id === s.currentId); });
export async function drag(page, locator, dx, dy) {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

let failed = false;
export async function check(name, fn) {
  const from = Date.now();
  try {
    await fn();
    console.log(`ok    ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed = true;
    console.log(`FAIL  ${name}\n      ${(e.stack || e.message).split("\n").slice(0, 7).join("\n      ")}`);
  }
}
export async function finish() {
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
}
