// Drives the whole app in a real browser. Library URLs are answered from node_modules (same files as the CDN).
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { serve } from "../scripts/serve.mjs";

const OUT = new URL("../test-output/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
const server = await serve(4199);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

const LIBS = {
  "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js": "node_modules/three/build/three.module.min.js",
  "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js": "node_modules/htm/preact/standalone.module.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js": "node_modules/jspdf/dist/jspdf.umd.min.js",
};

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

async function open(viewport, { claude = true, hash = "", colorScheme = "light" } = {}) {
  const context = await browser.newContext({ viewport, colorScheme, hasTouch: viewport.width < 600 });
  await context.route(/^https:\/\//, async (route) => {
    const url = route.request().url();
    if (LIBS[url]) return route.fulfill({ body: await readFile(new URL(`../${LIBS[url]}`, import.meta.url)), contentType: "text/javascript", headers: { "access-control-allow-origin": "*" } });
    return route.fulfill({ body: "", contentType: "text/css" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (claude) await page.addInitScript(fakeClaude);
  await page.goto(`http://localhost:4199/${hash}`);
  return { page, errors, context };
}

const kpi = (page, label) => page.locator(".stat", { has: page.locator(".stat-label", { hasText: label }) }).locator(".stat-value").first();
const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(`ok    ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}\n      ${e.message.split("\n").slice(0, 4).join("\n      ")}`);
  }
}

const desk = await open({ width: 1440, height: 900 });
const { page } = desk;

await check("studio loads with a 3D model and labels", async () => {
  await page.waitForFunction(() => window.__studio?.after, null, { timeout: 30000 });
  assert.equal(await page.locator(".canvas-host canvas").count(), 1);
  assert.equal(await page.locator(".room-label:visible").count(), 5);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}01-studio-compare.png` });
});

await check("real materials and furniture load", async () => {
  await page.waitForFunction(() => window.__studio.detailed, null, { timeout: 60000 });
  await page.waitForFunction(() => !/Loading/.test(document.querySelector(".stage-hint").textContent));
  const photographed = await page.evaluate(() => {
    let n = 0;
    window.__studio.after.group.traverse((o) => { if (o.material?.normalMap && o.material.metalnessMap) n++; });
    return n;
  });
  assert.ok(photographed > 5, `only ${photographed} photographed furniture parts`);
});

await check("switching a renovation changes cost and profit", async () => {
  await page.locator(".room-tabs button", { hasText: "Kitchen" }).click();
  const before = [await kpi(page, "Renovation").textContent(), await kpi(page, "Profit after tax").textContent()];
  await page.locator("label[for=pkg-kitchen]").click();
  assert.notEqual(await kpi(page, "Renovation").textContent(), before[0]);
  assert.notEqual(await kpi(page, "Profit after tax").textContent(), before[1]);
  await page.locator("label[for=pkg-kitchen]").click();
  assert.equal(await kpi(page, "Renovation").textContent(), before[0]);
  await page.locator("#tier-kitchen-premium").click();
  await page.screenshot({ path: `${OUT}02-studio-kitchen.png` });
  await page.locator("#tier-kitchen-mid").click();
});

await check("camera views and walk-in", async () => {
  await page.locator("#mode-after").click();
  await page.locator("#view-plan").click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}03-plan.png` });
  await page.locator("#view-walk").click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}04-walk-after.png` });
  await page.locator("#mode-before").click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}05-walk-today.png` });
  await page.locator("#view-dollhouse").click();
  await page.locator("#mode-after").click();
  await page.selectOption("#style", "modern");
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}06-modern.png` });
  await page.selectOption("#style", "nordic");
  await page.locator("#mode-compare").click();
});

await check("clicking a room in 3D selects it; divider moves", async () => {
  await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  await page.waitForTimeout(600);
  const box = await page.locator(".room-label", { hasText: "Living" }).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 28);
  await page.waitForSelector(".room-editor h2:has-text('Living room')", { timeout: 5000 });
  const divider = await page.locator(".divider").boundingBox();
  await page.mouse.move(divider.x + 14, divider.y + divider.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(divider.x + 214, divider.y + divider.height * 0.55, { steps: 4 });
  await page.mouse.up();
  assert.ok((await page.locator(".divider").boundingBox()).x > divider.x + 150);
});

await check("money model: sliders, override, tax profile", async () => {
  await page.goto("http://localhost:4199/#money");
  await page.waitForSelector(".waterfall");
  await page.screenshot({ path: `${OUT}07-money.png`, fullPage: true });
  const before = await kpi(page, "Profit after tax").textContent();
  await page.locator("#price").fill("200000");
  assert.notEqual(await kpi(page, "Profit after tax").textContent(), before);
  await page.locator("#sale").fill("300000");
  await page.getByText("Go back to the modelled price").click();
  await page.locator("#tax-individual").click();
  await page.getByText("capital income tax", { exact: false }).first().waitFor();
  await page.locator("#tax-company").click();
  await page.locator("#price").fill("215000");
  assert.equal(await kpi(page, "Profit after tax").textContent(), before);
  await page.locator("#pay-sauna-sauna").count();
  const total = await page.locator(".payoff li").count();
  assert.ok(total > 8);
});

await check("official sale prices for the postal code", async () => {
  await page.goto("http://localhost:4199/#money");
  const box = page.locator("#official");
  await box.waitFor();
  assert.match(await box.textContent(), /two-room flats in 00530/);
  assert.match(await box.textContent(), /Statistics Finland/);
  await page.locator("#use-official").click();
  await page.waitForFunction(() => /8 % below/.test(document.querySelector("#official").textContent));
});

await check("add a property and get its own model", async () => {
  await page.goto("http://localhost:4199/#portfolio");
  await page.screenshot({ path: `${OUT}08-portfolio.png`, fullPage: true });
  await page.getByRole("button", { name: "Add a property" }).click();
  await page.locator("#new-district").fill("Vallila");
  await page.locator("#new-area").fill("72");
  await page.selectOption("#new-layout", "3h+k+s");
  await page.locator("#new-buildYear").fill("1968");
  await page.locator("#new-price").fill("189000");
  await page.locator("#new-balcony").check();
  await page.getByRole("button", { name: "Create and open in 3D" }).click();
  await page.waitForSelector(".room-label:has-text('Sauna')");
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}09-new-property.png` });
});

await check("price list edit flows into the estimate", async () => {
  await page.selectOption("#project-select", "kallio");
  await page.goto("http://localhost:4199/#studio");
  const before = await kpi(page, "Renovation").textContent();
  await page.goto("http://localhost:4199/#prices");
  await page.locator('[id="price-kitchen.cabinets-mid"]').fill("3000");
  await page.locator('[id="price-kitchen.cabinets-mid"]').blur();
  await page.goto("http://localhost:4199/#studio");
  assert.notEqual(await kpi(page, "Renovation").textContent(), before);
  await page.goto("http://localhost:4199/#prices");
  await page.getByRole("button", { name: "Clear my prices" }).click();
});

await check("client report shows pictures and saves a PDF", async () => {
  await page.goto("http://localhost:4199/#report");
  await page.waitForSelector(".pictures img");
  await page.screenshot({ path: `${OUT}10-report.png`, fullPage: true });
  await page.getByRole("button", { name: "Download PDF" }).click();
  await page.waitForFunction(() => window.__saved, null, { timeout: 30000 });
  const saved = await page.evaluate(() => window.__saved);
  await writeFile(`${OUT}report.pdf`, Buffer.from(saved.bytes));
  assert.equal(Buffer.from(saved.bytes.slice(0, 4)).toString(), "%PDF");
});

await check("AI chat changes the model through tools", async () => {
  await page.goto("http://localhost:4199/#studio");
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.locator("#ask-input:not([disabled])").fill("Make the kitchen premium");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByText("TEST reply.", { exact: false }).waitFor();
  await page.getByText("New kitchen: premium in Kitchen").waitFor();
  const sent = await page.evaluate(() => JSON.stringify(window.__calls[0].input));
  assert.ok(!sent.includes("Esimerkkikatu"), "street address must not be sent");
});

await check("AI suggestions, photo and market search", async () => {
  await page.getByRole("button", { name: "Best renovations" }).click();
  await page.getByText("TEST headline.").waitFor();
  assert.equal(await page.locator(".picks li").count(), 1);
  await page.getByRole("button", { name: "Apply these to the model" }).click();
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1600, height: 1200 });
    c.getContext("2d").fillRect(100, 100, 900, 700);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.locator("#photo-input").setInputFiles({ name: "kitchen.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByText("TEST photo summary.").waitFor();
  const image = await page.evaluate(() => window.__calls.at(-1).image);
  assert.equal(image.type, "image/jpeg");
  assert.equal(await page.locator(".photo-result li").count(), 1);
  await page.getByRole("button", { name: "Add to the plan" }).click();
  await page.getByRole("button", { name: "Search market prices" }).click();
  await page.getByText("TEST market answer.").waitFor();
  assert.equal(await page.locator(".sources a").count(), 1);
  await page.screenshot({ path: `${OUT}11-assistant.png` });
});

const project = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flipwise.demo.v1")); return s.projects.find((p) => p.id === s.currentId); });
const roomBox = (id) => page.locator(`.plan-room[data-room=${id}] > rect`).first().evaluate((r) => ({ x: +r.getAttribute("x"), z: +r.getAttribute("y"), w: +r.getAttribute("width"), d: +r.getAttribute("height"), screen: r.getBoundingClientRect().toJSON() }));
const drag = async (locator, dx, dy) => {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
};
const closeAssistant = async () => { if (await page.locator(".assistant").count()) await page.locator(".assistant header button").click(); };

await check("layout editor: drag a wall, costs and 3D follow, undo restores", async () => {
  await closeAssistant();
  await page.goto("http://localhost:4199/#studio");
  await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  await page.locator("#view-edit").click();
  await page.waitForSelector(".editor svg .plan-room");
  const before = await roomBox("kitchen"), hall = await roomBox("hall"), cost = await kpi(page, "Renovation").textContent();
  await page.mouse.click(before.screen.x + before.screen.width / 2, before.screen.y + before.screen.height * 0.8);
  await drag(page.locator("[data-edge=left]"), -(before.screen.width / before.w) * 0.5, 0);
  const after = await roomBox("kitchen");
  assert.ok(after.w > before.w + 0.35, `kitchen should be wider: ${before.w} -> ${after.w}`);
  assert.ok((await roomBox("hall")).w < hall.w - 0.35, "the hall gives up the space");
  assert.notEqual(await kpi(page, "Renovation").textContent(), cost);
  await page.getByText("of wall comes out", { exact: false }).or(page.getByText("m of new wall", { exact: false })).first().waitFor();
  await page.screenshot({ path: `${OUT}16-editor.png` });
  await page.getByRole("button", { name: "Undo" }).click();
  assert.equal((await roomBox("kitchen")).w.toFixed(2), before.w.toFixed(2));
  assert.equal(await kpi(page, "Renovation").textContent(), cost);
  await page.getByRole("button", { name: "Redo" }).click();
  assert.ok((await roomBox("kitchen")).w > before.w + 0.35);
});

await check("layout editor: open a wall, add and delete a room, move the front door", async () => {
  const link = page.locator("[id^=link-hall-open], #link-hall-open");
  await link.click();
  assert.equal(await page.evaluate(() => document.querySelector("#link-hall-open").getAttribute("aria-pressed")), "true");
  await page.locator("#room-name").fill("Open kitchen");
  await page.locator("#room-name").blur();
  assert.equal((await project()).planAfter.rooms.find((r) => r.id === "kitchen").name, "Open kitchen");
  // Make space, then add a room in it and take it away again.
  const living = await roomBox("living");
  await page.mouse.click(living.screen.x + 30, living.screen.y + living.screen.height - 30);
  await page.locator("#room-d").fill((living.d - 1.2).toFixed(2));
  await page.locator("#room-d").blur();
  const rooms = await page.locator(".plan-room").count();
  await page.locator(".editor svg").click({ position: { x: 8, y: 8 } });
  await page.selectOption("#add-room", "sauna");
  assert.equal(await page.locator(".plan-room").count(), rooms + 1);
  await page.locator("#delete-room").click();
  assert.equal(await page.locator(".plan-room").count(), rooms);
  await page.locator("#reset-layout").click();
  assert.equal((await project()).planAfter, undefined);
});

await check("furniture editor: drag, turn, remove, add, reset", async () => {
  await page.locator("#editor-furniture").click();
  const sofa = page.locator('[data-item="living:sofa-0"] rect');
  await sofa.waitFor();
  await drag(sofa, 0, -50);
  const moved = (await project()).furniture.living;
  assert.ok(moved.some((i) => i.type === "sofa"));
  await page.locator("#turn-item").click();
  const turned = (await project()).furniture.living.find((i) => i.type === "sofa");
  assert.equal(turned.r, (moved.find((i) => i.type === "sofa").r + 90) % 360);
  await page.selectOption("#add-item", "bookshelf");
  assert.ok((await project()).furniture.living.some((i) => i.type === "bookshelf"));
  await page.screenshot({ path: `${OUT}17-furniture.png` });
  await page.locator("#remove-item").click();
  assert.ok(!(await project()).furniture.living.some((i) => i.type === "bookshelf"));
  await page.getByRole("button", { name: "Arrange automatically" }).click();
  assert.equal((await project()).furniture.living, undefined);
  await page.locator("#editor-rooms").click();
});

await check("furniture can be dragged in the 3D view", async () => {
  await page.locator("#view-dollhouse").click();
  await page.locator("#mode-after").click();
  await page.waitForTimeout(1200);
  const spot = await page.evaluate(() => {
    const s = window.__studio;
    const holder = s.after.furniture.find((h) => h.userData.roomId === "living" && h.userData.itemId === "sofa-0");
    const v = holder.position.clone().add(s.after.offset);
    v.y = 0.4;
    v.project(s.camera);
    const r = s.renderer.domElement.getBoundingClientRect();
    return { x: r.x + ((v.x + 1) / 2) * r.width, y: r.y + ((1 - v.y) / 2) * r.height };
  });
  const angle = await page.evaluate(() => window.__studio.orbit.azimuth);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x + 60, spot.y - 40, { steps: 6 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__studio.orbit.azimuth), angle, "the camera must not turn while dragging furniture");
  assert.ok((await project()).furniture?.living?.some((i) => i.type === "sofa"), "the new position is saved");
});

await check("materials and appliances change the look and the price", async () => {
  await page.locator(".room-tabs button", { hasText: "Kitchen" }).click();
  const cost = await kpi(page, "Renovation").textContent();
  await page.locator('[data-part=fronts] [data-value=walnut]').click();
  await page.locator('[data-part=counter] [data-value=marble]').click();
  await page.locator('[data-part=handles] [data-value=brass]').click();
  const dearer = await kpi(page, "Renovation").textContent();
  assert.notEqual(dearer, cost);
  await page.selectOption("#appliance-fridge", "american");
  await page.selectOption("#appliance-oven", "cooker");
  assert.ok(await page.locator("#appliance-hob").isDisabled());
  assert.notEqual(await kpi(page, "Renovation").textContent(), dearer);
  await page.locator('[data-part=floor] [data-value=herring-smoked]').click();
  await page.locator("[data-all=floor]").click();
  const p = await project();
  assert.equal(p.finishes.living.floor, "herring-smoked");
  assert.equal(p.finishes.kitchen.fronts, "walnut");
  await page.locator("#view-walk").click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}18-kitchen-picked.png` });
});

await check("budget, mid and premium show different homes", async () => {
  await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  await page.locator("#view-dollhouse").click();
  const seen = {};
  for (const level of ["budget", "mid", "premium"]) {
    await page.locator(`#level-${level}`).click();
    await page.waitForTimeout(1200);
    seen[level] = { cost: await kpi(page, "Renovation").textContent(), picture: await page.evaluate(() => window.__studio.snapshot("after")) };
    await page.screenshot({ path: `${OUT}19-level-${level}.png` });
    await page.locator("#view-walk").click();
    for (const room of ["Kitchen", "Bathroom", "Living room"]) {
      await page.locator(".walk-rooms button", { hasText: room }).click();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}20-${level}-${room.split(" ")[0].toLowerCase()}.png` });
    }
    await page.locator("#view-dollhouse").click();
    await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  }
  assert.equal(new Set(Object.values(seen).map((s) => s.cost)).size, 3);
  assert.equal(new Set(Object.values(seen).map((s) => s.picture)).size, 3);
  await page.locator("#level-mid").click();
});

await check("today's prices and market: review first, then apply", async () => {
  await page.locator("#view-dollhouse").click();
  const cost = await kpi(page, "Renovation").textContent();
  await page.goto("http://localhost:4199/#prices");
  await page.locator("#check-prices:not([disabled])").click();
  await page.locator(".changes tbody tr").first().waitFor();
  assert.equal(await page.locator(".changes tbody tr").count(), 2, "the line without a link is dropped");
  const sent = await page.evaluate(() => window.__calls.at(-1));
  assert.ok(sent.webSearch);
  assert.ok(!sent.input.includes("Esimerkkikatu"));
  await page.screenshot({ path: `${OUT}21-prices.png` });
  await page.locator("#apply-prices").click();
  await page.getByText("Updated 2 prices.").waitFor();
  assert.equal(await page.locator(".price-table a").count(), 2);
  await page.goto("http://localhost:4199/#studio");
  assert.notEqual(await kpi(page, "Renovation").textContent(), cost);
  await page.goto("http://localhost:4199/#money");
  await page.locator("#check-market:not([disabled])").click();
  await page.locator("#apply-market").click();
  await page.getByText("Web check: TEST review", { exact: false }).first().waitFor();
  assert.equal((await project()).market.ceilingPerM2, 7300);
  await page.goto("http://localhost:4199/#prices");
  await page.getByRole("button", { name: "Clear my prices" }).click();
  await page.goto("http://localhost:4199/#studio");
});

await check("photo: ray traces the view and goes back", async () => {
  await page.locator("#view-dollhouse").click();
  await page.locator("#mode-compare").click();
  await page.waitForTimeout(600);
  await page.locator("#take-photo").click();
  await page.getByText(/Developing… [1-9]\d* passes/).waitFor({ timeout: 150000 });
  assert.equal(await page.locator(".photo-host canvas").count(), 1);
  await page.screenshot({ path: `${OUT}22-photo.png`, timeout: 60000 });
  await page.locator("#close-photo").click({ timeout: 60000 });
  await page.locator(".photo-overlay").waitFor({ state: "detached" });
});

await check("changes survive a reload", async () => {
  await page.reload();
  await page.waitForSelector(".room-label");
  assert.equal(await page.locator("#project-select option").count(), 5);
});
await check("no errors in the desktop session", async () => assert.deepEqual(desk.errors, []));

const phone = await open({ width: 390, height: 844 }, { claude: false });
await check("phone: studio fits, no sideways scroll, AI fallback is honest", async () => {
  await phone.page.waitForSelector(".room-label");
  await phone.page.waitForTimeout(900);
  await phone.page.screenshot({ path: `${OUT}12-phone.png` });
  for (const hash of ["studio", "money", "portfolio", "report", "prices"]) {
    await phone.page.goto(`http://localhost:4199/#${hash}`);
    await phone.page.waitForTimeout(300);
    const overflow = await phone.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${hash} scrolls sideways by ${overflow}px`);
    await phone.page.screenshot({ path: `${OUT}13-phone-${hash}.png`, fullPage: hash !== "studio" });
  }
  await phone.page.goto("http://localhost:4199/#studio");
  await phone.page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await phone.page.getByText("AI is not available in this view").waitFor();
  await phone.page.getByRole("button", { name: "Best renovations" }).click();
  await phone.page.getByText("not AI", { exact: false }).waitFor();
  assert.deepEqual(phone.errors, []);
});

const dark = await open({ width: 1440, height: 900 }, { colorScheme: "dark" });
await check("dark theme renders", async () => {
  await dark.page.waitForSelector(".room-label");
  await dark.page.waitForTimeout(900);
  await dark.page.screenshot({ path: `${OUT}14-dark.png` });
});

// The single file must work by double-click, with no internet at all.
const offline = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await offline.route(/^https?:\/\//, (route) => route.abort());
const filePage = await offline.newPage();
const fileErrors = [];
filePage.on("pageerror", (e) => fileErrors.push(e.message));
await check("single HTML file works offline: 3D, photo and PDF download", async () => {
  await filePage.goto(new URL("../dist/FlipWise.html", import.meta.url).href);
  await filePage.waitForSelector(".room-label", { timeout: 30000 });
  await filePage.waitForTimeout(900);
  await filePage.screenshot({ path: `${OUT}15-file.png` });
  await filePage.waitForFunction(() => window.__studio.detailed, null, { timeout: 60000 });
  await filePage.locator("#take-photo").click();
  await filePage.getByText(/Developing… [1-9]\d* passes/).waitFor({ timeout: 150000 });
  await filePage.locator("#close-photo").click({ timeout: 60000 });
  await filePage.getByRole("link", { name: "Client report" }).click();
  await filePage.waitForSelector(".pictures img");
  const [download] = await Promise.all([filePage.waitForEvent("download"), filePage.getByRole("button", { name: "Download PDF" }).click()]);
  assert.equal((await readFile(await download.path())).subarray(0, 4).toString(), "%PDF");
  assert.deepEqual(fileErrors, []);
});

console.log(results.join("\n"));
await browser.close();
server.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
