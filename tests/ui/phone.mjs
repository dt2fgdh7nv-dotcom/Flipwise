import { assert, base, check, finish, open, OUT, PHONE, settled } from "./lib.mjs";

// Counts what makes phones run out of memory: 3D contexts, pixels held in canvases, and downloads.
const count = (page) => page.addInitScript(() => {
  const contexts = new Set(), canvases = new Set(), made = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const found = made.call(this, type, ...rest);
    if (found) (/webgl/.test(type) ? contexts : canvases).add(/webgl/.test(type) ? found : new WeakRef(this));
    return found;
  };
  window.__held = () => ({ contexts: contexts.size, canvasMB: [...canvases].reduce((n, c) => n + (c.deref()?.width || 0) * (c.deref()?.height || 0) * 4, 0) / 1e6 });
});

const asked = [];
const { page, errors } = await open({ ...PHONE, before: async (p) => { await count(p); p.on("request", (r) => r.url().startsWith(base) && asked.push(r.url())); } });

await check("phone: light to load, one 3D view, no memory held in canvases", async () => {
  await settled(page);
  assert.ok(asked.length <= 14, `${asked.length} downloads`);
  for (const level of ["premium", "budget"]) {
    await page.locator(`#level-${level}`).click();
    await page.waitForTimeout(500);
    await settled(page);
  }
  for (const hash of ["report", "money", "studio"]) {
    await page.goto(`${base}#${hash}`);
    await page.waitForTimeout(700);
  }
  await settled(page);
  const held = await page.evaluate(() => __held());
  assert.equal(held.contexts, 1, "3D contexts");
  assert.ok(held.canvasMB < 30, `${held.canvasMB.toFixed(0)} MB in canvases`);
});

await check("phone: the 3D view comes back after the device takes its graphics memory away", async () => {
  const before = await page.evaluate(() => __studio.renderer.domElement === document.querySelector(".canvas-host canvas"));
  assert.ok(before);
  await page.evaluate(() => { __studio.first = __studio.renderer; __studio.renderer.getContext().getExtension("WEBGL_lose_context").loseContext(); });
  await page.waitForFunction(() => __studio.renderer && !__studio.broken && !__studio.renderer.getContext().isContextLost() && (__studio.before || __studio.after) && !__studio.frame, null, { timeout: 40000 });
  await settled(page);
  assert.ok(await page.locator(".room-label:visible").count() > 3);
  await page.screenshot({ path: `${OUT}23-recovered.png` });
});

await check("phone: studio fits, no sideways scroll, AI fallback is honest", async () => {
  await page.waitForSelector(".room-label");
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}12-phone.png` });
  for (const hash of ["studio", "money", "portfolio", "report", "prices"]) {
    await page.goto(`${base}#${hash}`);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${hash} scrolls sideways by ${overflow}px`);
    await page.screenshot({ path: `${OUT}13-phone-${hash}.png`, fullPage: hash !== "studio" });
  }
  await page.goto(base + "#studio");
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.getByText("AI is not available in this view").waitFor();
  await page.getByRole("button", { name: "Best renovations" }).click();
  await page.getByText("not AI", { exact: false }).waitFor();
  assert.deepEqual(errors, []);
});

/* ------------------------------------------------------------ bad connections */

/** Makes the first `times` requests for matching files fail. */
const flaky = (pattern, times) => async (page, context) => {
  const seen = new Map();
  await context.route(pattern, (route) => {
    const name = new URL(route.request().url()).pathname, n = (seen.get(name) || 0) + 1;
    seen.set(name, n);
    return n <= times ? route.abort("connectionreset") : route.continue();
  });
};

await check("bad connection: every file failing twice still ends in a working, detailed model", async () => {
  const shaky = await open({ ...PHONE, before: flaky(/localhost.*\.(js|json|jpg)/, 2) });
  await settled(shaky.page);
  assert.ok(await shaky.page.locator(".room-label:visible").count() > 3);
  assert.equal(shaky.errors.filter((e) => !/Failed to load resource/.test(e)).length, 0);
  await shaky.context.close();
});

await check("no 3D download at all: costs work, and Try again brings the model", async () => {
  let down = true;
  const cut = await open({ ...PHONE, before: (_, context) => context.route(/three-d\.js/, (route) => (down ? route.abort("connectionreset") : route.continue())) });
  await cut.page.locator("#retry-3d").waitFor({ timeout: 40000 });
  assert.ok(await cut.page.locator(".stat-value").first().textContent());
  await cut.page.screenshot({ path: `${OUT}24-no-3d.png` });
  down = false;
  await cut.page.locator("#retry-3d").click();
  await settled(cut.page);
  await cut.context.close();
});

await check("no pictures at all: the model is drawn without them", async () => {
  const plain = await open({ ...PHONE, before: (_, context) => context.route(/assets\//, (route) => route.abort("connectionreset")) });
  await plain.page.waitForFunction(() => window.__studio?.after || window.__studio?.before, null, { timeout: 40000 });
  assert.ok(await plain.page.locator(".room-label:visible").count() > 3);
  await plain.context.close();
});
await finish();
