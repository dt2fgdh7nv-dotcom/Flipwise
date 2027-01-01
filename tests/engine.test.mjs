import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS, TIERS } from "../web/js/catalog.js";
import { generateLayout, parseLayout } from "../web/js/layout.js";
import { analyze, analyzeDeal, capitalIncomeTax, estimate, maxOffer, packageLines, packagesFor, payoff, setPackage, unitPrice, PACKAGES } from "../web/js/engine.js";
import { demoProjects, newProject } from "../web/js/data.js";
import { afterPlan, areaOf, buildPlan, cellsOf, layoutDiff, linkKey, todayPlan, todaySpec, toSpec, unreachable } from "../web/js/layout.js";
import { addRoom, blankSpec, drawRoom, footprint, moveWall, relocate, removeRoom, scaleTo, setLink, splitRoom } from "../web/js/edit.js";
import { furnitureFor } from "../web/js/arrange.js";
import { applyPrices, marketResult, priceChanges, wanted } from "../web/js/live.js";
import { officialMarket, officialPrice } from "../web/js/statfin.js";

const [kallio, porvoo, tikkurila] = ["kallio", "porvoo", "tikkurila"].map((id) => demoProjects().find((p) => p.id === id));
const layouts = ["1h+kk", "1h+k", "2h+k", "2h+kt+s", "3h+k", "3h+k+s", "4h+k+s", "5h+k+s", "2h+k+wc", "3h+k+khh+wc+s", "4h+k+wc+vh", "4h+k+khh+wc+vh+s"];

test("layout notation", () => {
  assert.deepEqual(parseLayout("3h + k + s"), { bedrooms: 2, kitchenette: false, sauna: true, wc: false, utility: false, closet: false });
  assert.deepEqual(parseLayout("4h+k+khh+wc+vh+s"), { bedrooms: 3, kitchenette: false, sauna: true, wc: true, utility: true, closet: true });
  assert.equal(parseLayout("1h+kk").kitchenette, true);
});

test("floor plans have no overlaps, match the area, and every room is reachable", () => {
  for (const layout of layouts)
    for (const area of [24, 40, 55, 75, 95, 130])
      for (const balcony of [false, true]) {
        const plan = generateLayout({ area, layout, sauna: false, balcony });
        const indoor = plan.rooms.filter((r) => !r.outdoor);
        const total = indoor.reduce((s, r) => s + areaOf(r), 0);
        assert.ok(Math.abs(total - area) < 0.5, `${layout} ${area}: ${total}`);
        const cells = plan.cells.filter((r) => !r.outdoor);
        for (const a of cells)
          for (const b of cells)
            if (a !== b) {
              const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const oz = Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
              assert.ok(ox < 0.01 || oz < 0.01, `${layout} ${area}: ${a.id} overlaps ${b.id}`);
            }
        const seen = new Set(["hall"]);
        for (let i = 0; i < plan.cells.length; i++)
          for (const r of plan.cells) if (seen.has(r.id)) for (const d of r.doors) seen.add(d.to);
        for (const r of plan.rooms) assert.ok(seen.has(r.id), `${layout} ${area} balcony=${balcony}: ${r.id} unreachable`);
      }
});

test("demo plans: living room opens into the hall, not the bathroom", () => {
  for (const p of demoProjects()) {
    const living = generateLayout(p).rooms.find((r) => r.id === "living");
    assert.ok(living.doors.some((d) => d.to === "hall"), p.id);
    assert.ok(!living.doors.some((d) => d.to === "bathroom"), p.id);
  }
});

test("every package only uses priced items, in every tier", () => {
  const room = { id: "x", w: 3, d: 3, doors: [], windows: [] };
  for (const [pkg, def] of Object.entries(PACKAGES))
    for (const type of def.rooms)
      for (const tier of TIERS)
        for (const [code, qty] of packageLines({ ...room, type }, pkg, tier)) {
          assert.ok(ITEMS[code], code);
          assert.ok(qty > 0, `${pkg} ${code}`);
        }
  for (const [code, item] of Object.entries(ITEMS)) for (const tier of TIERS) assert.ok(item[tier][0] <= item[tier][1], code);
});

test("exclusive packages replace each other", () => {
  let scope = setPackage({}, "kitchen", "kitchen", "mid");
  scope = setPackage(scope, "kitchen", "refresh", "budget");
  assert.deepEqual(scope.kitchen, { refresh: "budget" });
  assert.deepEqual(setPackage(scope, "kitchen", "refresh", "off").kitchen, {});
});

test("asbestos survey is added for old buildings when something is demolished", () => {
  const plan = generateLayout(kallio);
  assert.ok(estimate(kallio, plan).lines.some((l) => l.code === "general.asbestos"));
  assert.ok(!estimate({ ...kallio, buildYear: 2001 }, plan).lines.some((l) => l.code === "general.asbestos"));
  assert.equal(estimate({ ...kallio, scope: {} }, plan).total, 0);
});

test("own prices override the catalogue", () => {
  assert.equal(unitPrice("walls.paint", "mid", { "walls.paint": { mid: 20 } }).typical, 20);
  assert.equal(unitPrice("walls.paint", "mid").typical, 15.5);
});

test("deal maths for a housing company share", () => {
  const p = { ownership: "share", deal: { price: 200000, debtShare: 10000, hoitovastike: 250, rahoitusvastike: 50, utilities: 60, otherBuy: 500, otherSell: 1000, agentPct: 3, ltv: 50, loanFee: 1000, taxProfile: "company" } };
  const r = analyzeDeal(p, { sale: 280000, renoExVat: 30000, months: 6, rate: 6, contingency: 0.1 });
  assert.equal(r.transferTax, 3150);
  assert.equal(r.acquisition, 213650);
  assert.equal(Math.round(r.renovation), 41415);
  assert.equal(r.interest, 3000);
  assert.equal(r.holding, 6160);
  assert.equal(Math.round(r.selling), 11542);
  assert.equal(Math.round(r.totalCost), 272767);
  assert.equal(Math.round(r.profit), Math.round(7233 * 0.82)); // 18 % corporate tax from 2027
  const atBreakEven = analyzeDeal(p, { sale: r.breakEven, renoExVat: 30000, months: 6, rate: 6 });
  assert.ok(Math.abs(atBreakEven.profitBeforeTax) < 0.01);
});

test("real estate: 3 % transfer tax, no debt share", () => {
  const r = analyzeDeal({ ...kallio, ownership: "real" }, { sale: 300000, renoExVat: 0, months: 3, rate: 5 });
  assert.equal(r.debt, 0);
  assert.equal(r.transferTax, 215000 * 0.03);
});

test("individual capital income tax is progressive", () => {
  assert.equal(capitalIncomeTax(10000), 3000);
  assert.equal(capitalIncomeTax(40000), 12400);
  assert.equal(capitalIncomeTax(-1), 0);
});

test("maximum offer reaches the target return", () => {
  const plan = generateLayout(porvoo);
  const a = analyze(porvoo, plan, {}, 2027);
  const offer = maxOffer(porvoo, a.base, 0.1);
  assert.ok(offer > 0 && offer < porvoo.deal.price);
  assert.ok(analyzeDeal(porvoo, { ...a.base, price: offer }).roi >= 0.1);
  assert.ok(analyzeDeal(porvoo, { ...a.base, price: offer + 500 }).roi < 0.1);
});

test("the demo tells three different stories", () => {
  const run = (p) => analyze(p, generateLayout(p), {}, 2027);
  assert.ok(run(kallio).expected.profit > 10000);
  assert.ok(run(porvoo).expected.profit < 0);
  assert.ok(run(tikkurila).actual.profit > 10000);
  assert.ok(run(porvoo).risks.some((r) => r.title.startsWith("Pipe renovation")));
  assert.ok(run(kallio).risks.some((r) => r.title.startsWith("Facade")));
  const bath = payoff(porvoo, generateLayout(porvoo), {}, 2027).find((r) => r.pkg === "bathroom");
  assert.ok(bath.net < 0, "bathroom before a pipe renovation should not pay off");
});

test("value is capped at what the area pays", () => {
  const p = { ...kallio, market: { ...kallio.market, ceilingPerM2: 5200 } };
  const a = analyze(p, generateLayout(p), {}, 2027);
  assert.ok(a.val.capped);
  assert.equal(Math.round(a.val.sale), Math.round(5200 * p.area));
});

test("a new property gets a model and numbers straight away", () => {
  const p = newProject({ type: "apartment", ownership: "share", area: 62, layout: "3h+k+s", buildYear: 1985, condition: "fair", price: 189000, debtShare: 12000, hoitovastike: 260 });
  const plan = generateLayout(p);
  assert.ok(plan.rooms.some((r) => r.type === "sauna"));
  const a = analyze(p, plan, {}, 2027);
  assert.ok(a.est.total > 10000 && Number.isFinite(a.expected.roi));
  for (const r of plan.rooms) assert.ok(packagesFor(r).length >= 1);
});

const shape = (plan) => plan.rooms.map((r) => [r.id, r.x, r.z, r.w, r.d].map((v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)));

test("an unedited layout survives the round trip to the editor", () => {
  for (const p of demoProjects()) {
    const plan = todayPlan(p);
    assert.deepEqual(shape(buildPlan(toSpec(plan))), shape(plan), p.id);
    const diff = layoutDiff(plan, afterPlan(p));
    assert.equal(diff.removed, 0);
    assert.equal(diff.added, 0);
  }
});

test("moving and opening walls is costed and flagged", () => {
  const spec = toSpec(todayPlan(kallio));
  const plain = analyze(kallio, todayPlan(kallio), {}, 2027, todayPlan(kallio));
  assert.ok(!plain.est.groups.some((g) => g.pkg === "layout"));

  for (const edited of [setLink(spec, linkKey("hall", "kitchen"), { type: "open" }), moveWall(spec, "kitchen", "left", spec.rooms.find((r) => r.id === "kitchen").x - 0.5)]) {
    const project = { ...kallio, planAfter: edited };
    const a = analyze(project, afterPlan(project), {}, 2027, todayPlan(project));
    assert.ok(a.est.groups.some((g) => g.pkg === "layout"));
    assert.ok(a.est.total > plain.est.total);
  }
});

test("picked appliances are priced, keeping the old one is free", () => {
  const plan = todayPlan(kallio);
  const cost = (appliances) => estimate({ ...kallio, appliances }, plan).total;
  const base = cost({ fridge: "keep" });
  assert.ok(cost({ fridge: "american" }) > cost({ fridge: "steel" }));
  assert.ok(cost({ fridge: "steel" }) > base);
});

test("web prices need a link, are stored without VAT and odd ones stay unticked", () => {
  const est = estimate(kallio, todayPlan(kallio));
  const rows = wanted("plan", est);
  assert.ok(rows.length > 10 && rows.length <= 45);
  const [a, b, c] = rows;
  const old = unitPrice(a.code, a.tier).typical;
  const changes = priceChanges({ prices: [
    { id: a.id, price: old * 1.255 * 1.1, url: "https://example.com/a", source: "Shop" },
    { id: b.id, price: 50, url: "javascript:alert(1)" },
    { id: c.id, price: unitPrice(c.code, c.tier).typical * 10, url: "https://example.com/c" },
    { id: "nonsense|mid", price: 10, url: "https://example.com/d" },
  ] }, rows, {});
  assert.deepEqual(changes.map((x) => [x.id, x.use]), [[a.id, true], [c.id, false]]);
  const prices = applyPrices({}, changes);
  const updated = unitPrice(a.code, a.tier, prices);
  assert.ok(Math.abs(updated.typical - old * 1.1) < 0.02);
  assert.equal(updated.url, "https://example.com/a");
  assert.equal(unitPrice(c.code, c.tier, prices).custom, false);
});

test("market figures without a source are not used", () => {
  assert.equal(marketResult({ asIsPerM2: 5000, renovatedPerM2: 6000, sources: [] }, kallio), null);
  const found = marketResult({ asIsPerM2: 5000, renovatedPerM2: 999999, sources: [{ url: "https://example.com", title: "Review" }] }, kallio);
  assert.equal(found.asIs, Math.round((5000 * kallio.area) / 1000) * 1000);
  assert.equal(found.renovatedPerM2, null);
});

test("official prices: by postal code and size, neighbours when there are few sales, null when nothing is known", () => {
  const two = officialPrice(kallio);
  assert.match(two.place, /00530/);
  assert.equal(two.kind, "two-room flats");
  assert.ok(two.perM2 > 3000 && two.perM2 < 9000 && two.sales > 0);
  assert.equal(officialPrice(porvoo).kind, "terraced houses");
  assert.match(officialPrice({ ...kallio, postal: "00599" }).place, /005xx/);
  assert.equal(officialPrice({ ...kallio, postal: "" }), null);
  const market = officialMarket(kallio);
  assert.ok(market.asIs / kallio.area < two.perM2 && market.ceilingPerM2 > two.perM2);
});

test("asset groups: every model the app places is in one, with pictures inside the sheet and a whole mesh", async () => {
  const { readFile } = await import("node:fs/promises");
  const { default: sharp } = await import("sharp");
  const at = (p) => new URL(`../web/${p}`, import.meta.url);
  const models = {};
  for (const group of ["surfaces", "decor", "today", "mid", "premium"]) {
    const found = JSON.parse(await readFile(at(`assets/${group}.json`), "utf8"));
    const { width, height } = await sharp(await readFile(at(`assets/${group}.jpg`))).metadata();
    assert.ok(width <= 4096 && height <= 4096, `${group}.jpg is ${width} x ${height}, too large for some phones`);
    for (const [name, { parts, data }] of Object.entries(found.models || {})) {
      models[name] = group;
      const even = (n) => n + (n % 2);
      const bytes = parts.reduce((n, p) => n + p.vertices * 10 + p.indices * 2 + even(p.vertices * 3), 0);
      assert.equal(Buffer.from(data, "base64").length, bytes, `${name} is cut short`);
      for (const p of parts) for (const box of [p.map, p.normal, p.arm]) if (box) assert.ok(box[0] + box[2] <= width && box[1] + box[2] <= height, `${name} has a picture outside ${group}.jpg`);
    }
  }
  const source = await readFile(at("js/furniture.js"), "utf8");
  const used = new Set([...source.matchAll(/"((?:old|vase|armchair|coffee|tv|nightstand|shelf|chair|desk)-[a-z]+|plant|succulent|bowl|basket)"/g)].map((m) => m[1]));
  for (const name of used) assert.ok(models[name], `no model called ${name}`);
});

/* ------------------------------------------------------------ custom layouts */

const overlapping = (spec) => spec.rooms.filter((a, i) => spec.rooms.some((b, j) => j > i && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.02 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.02));
const floorArea = (spec) => spec.rooms.filter((r) => r.type !== "balcony").reduce((n, r) => n + r.w * r.d, 0);
const sound = (spec, what) => {
  assert.equal(overlapping(spec).length, 0, `${what}: rooms overlap`);
  const { noEntry, rooms } = unreachable(buildPlan(spec));
  assert.ok(!noEntry, `${what}: no front door`);
  assert.deepEqual(rooms.map((r) => r.id), [], `${what}: unreachable`);
};
const homes = [...demoProjects(), ...[30, 55, 75, 110].map((area, i) => newProject({ type: "apartment", ownership: "share", area, layout: ["1h+kk", "2h+k", "3h+k+s", "4h+k+wc+s"][i], price: 200000, debtShare: 0, buildYear: 1965, hoitovastike: 200, asIs: 210000, city: "Helsinki" }))];

test("a separate WC can be added to any home, as it is today or after, and taken away again", () => {
  for (const p of homes) {
    const spec = todaySpec(p), made = addRoom(spec, "wc", footprint(spec));
    assert.ok(made, `${p.name}: no space for a WC`);
    sound(made.spec, p.name);
    assert.ok(Math.abs(floorArea(made.spec) - floorArea(spec)) < 0.1, "the floor area stays");
    const wc = buildPlan(made.spec).rooms.find((r) => r.id === made.id);
    assert.equal(wc.type, "wc");
    assert.ok(areaOf(wc) >= 0.9 && areaOf(wc) < 3, `${p.name}: WC of ${areaOf(wc)} m2`);
    const types = furnitureFor({ ...p, furniture: {} }, wc).map((i) => i.type);
    assert.ok(types.includes("toilet") && types.includes("handBasin"), `${p.name}: ${types}`);
    sound(removeRoom(made.spec, made.id), `${p.name} without it`);
  }
});

test("a WC that is there already costs less than one that needs a new drain", () => {
  const spec = todaySpec(kallio), made = addRoom(spec, "wc", footprint(spec));
  const scope = setPackage(kallio.scope, made.id, "wc", "mid");
  const priced = (p) => estimate(p, afterPlan(p), {}, todayPlan(p)), cost = (p) => priced(p).total;
  const there = { ...kallio, plan: made.spec, scope }, fresh = { ...kallio, planAfter: made.spec, scope };
  const lines = (p) => priced(p).lines.map((l) => l.code);
  assert.ok(!lines(there).includes("wet.new_drain"));
  assert.ok(lines(fresh).includes("wet.new_drain"));
  assert.ok(cost(fresh) > cost(there));
  assert.ok(cost(there) > cost(kallio));
});

test("rooms can be split, drawn, made L-shaped and moved over others", () => {
  const spec = todaySpec(tikkurila), box = footprint(spec), m2 = floorArea(spec);
  const halves = splitRoom(spec, "bathroom", "x", "wc", box) || splitRoom(spec, "bathroom", "z", "wc", box);
  sound(halves.spec, "split");
  const living = spec.rooms.find((r) => r.id === "living");
  const corner = { x: living.x + 0.05, z: living.z + living.d - 1.6, w: 1.5, d: 1.55 };
  const drawn = drawRoom(spec, corner, "closet", box);
  sound(drawn.spec, "drawn");
  assert.ok(Math.abs(floorArea(drawn.spec) - m2) < 0.1);
  assert.equal(buildPlan(drawn.spec).rooms.find((r) => r.id === "living").parts?.length > 0 || cellsOf(buildPlan(drawn.spec).rooms.find((r) => r.id === "living")).length > 1, true, "the living room becomes L-shaped");
  const kitchen = spec.rooms.find((r) => r.id === "kitchen");
  const grown = drawRoom(spec, { x: kitchen.x, z: kitchen.z + kitchen.d, w: 1.4, d: 1.2 }, "kitchen", box, { into: "kitchen" });
  sound(grown.spec, "L-shaped kitchen");
  assert.ok(areaOf(buildPlan(grown.spec).rooms.find((r) => r.id === "kitchen")) > kitchen.w * kitchen.d + 1);
  const moved = relocate(spec, "kitchen", living.x + 0.5, living.z + 1, box);
  sound(moved, "moved");
  assert.ok(Math.abs(floorArea(moved) - m2) < 0.1);
});

test("starting from scratch, and scaling to the listed size", () => {
  const blank = blankSpec();
  sound(blank, "blank");
  const big = scaleTo(todaySpec(kallio), 60);
  assert.ok(Math.abs(floorArea(big) - 60) < 0.3);
  sound(big, "scaled");
});

test("layouts saved by the earlier version still work", () => {
  const old = { rooms: [{ id: "hall", type: "hall", name: "Hallway", x: 0, z: 0, w: 2, d: 2 }, { id: "bathroom", type: "bathroom", name: "Bathroom", x: 2, z: 0, w: 2, d: 2 }, { id: "living", type: "living", name: "Living room", x: 0, z: 2, w: 4, d: 4 }], links: { "d:hall:living": { type: "open" } }, windows: {}, entry: { room: "hall", side: "back", t: 0.5 } };
  sound(old, "old");
  const plan = afterPlan({ ...kallio, planAfter: old });
  assert.ok(plan.rooms.find((r) => r.id === "hall").doors.find((d) => d.to === "living").open);
});
