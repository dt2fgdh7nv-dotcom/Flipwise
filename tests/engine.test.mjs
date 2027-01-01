import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS, TIERS } from "../web/js/catalog.js";
import { generateLayout, parseLayout } from "../web/js/layout.js";
import { analyze, analyzeDeal, capitalIncomeTax, estimate, maxOffer, packageLines, packagesFor, payoff, setPackage, unitPrice, PACKAGES } from "../web/js/engine.js";
import { demoProjects, newProject } from "../web/js/data.js";

const [kallio, porvoo, tikkurila] = ["kallio", "porvoo", "tikkurila"].map((id) => demoProjects().find((p) => p.id === id));
const layouts = ["1h+kk", "1h+k", "2h+k", "2h+kt+s", "3h+k", "3h+k+s", "4h+k+s", "5h+k+s"];

test("layout notation", () => {
  assert.deepEqual(parseLayout("3h + k + s"), { bedrooms: 2, kitchenette: false, sauna: true });
  assert.equal(parseLayout("1h+kk").kitchenette, true);
});

test("floor plans have no overlaps, match the area, and every room is reachable", () => {
  for (const layout of layouts)
    for (const area of [24, 40, 55, 75, 95, 130])
      for (const balcony of [false, true]) {
        const plan = generateLayout({ area, layout, sauna: false, balcony });
        const indoor = plan.rooms.filter((r) => !r.outdoor);
        const total = indoor.reduce((s, r) => s + r.w * r.d, 0);
        assert.ok(Math.abs(total - area) < 0.5, `${layout} ${area}: ${total}`);
        for (const a of indoor)
          for (const b of indoor)
            if (a !== b) {
              const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const oz = Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
              assert.ok(ox < 0.01 || oz < 0.01, `${layout} ${area}: ${a.id} overlaps ${b.id}`);
            }
        const seen = new Set(["hall"]);
        for (let i = 0; i < plan.rooms.length; i++)
          for (const r of plan.rooms) if (seen.has(r.id)) for (const d of r.doors) seen.add(d.to);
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
