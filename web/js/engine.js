// FlipWise engine: pure functions, euros. One model drives cost, value, profit and risk.
import { ITEMS, PRICE_SOURCE } from "./catalog.js";
import { areaOf, roomMetrics, layoutDiff, WALL_H } from "./layout.js";
import { APPLIANCES, applianceCode, applianceFor, finish, PARTS, standsIn } from "./materials.js";

export const RATES = {
  transferShare: { value: 1.5, label: "Transfer tax, housing company shares", unit: "%", source: "Vero.fi", date: "2024-01-01" },
  transferReal: { value: 3, label: "Transfer tax, real estate", unit: "%", source: "Vero.fi", date: "2024-01-01" },
  corporate: { value: 18, label: "Corporate income tax", unit: "%", source: "Vero.fi, reform for tax year 2027", date: "2027-01-01" },
  capitalLow: { value: 30, label: "Capital income tax", unit: "%", source: "Vero.fi", date: "2016-01-01" },
  capitalHigh: { value: 34, label: "Capital income tax above €30,000", unit: "%", source: "Vero.fi", date: "2016-01-01" },
  presumption: { value: 20, label: "Deemed acquisition cost (individuals)", unit: "%", source: "Vero.fi", date: "2016-01-01" },
  vat: { value: 25.5, label: "VAT", unit: "%", source: "Vero.fi", date: "2024-09-01" },
};

export const STATUSES = { lead: "Lead", analyzing: "Analyzing", offer: "Offer made", purchased: "Purchased", renovating: "Renovating", listed: "Listed", sold: "Sold" };

const DRY = ["living", "bedroom", "hall", "kitchen", "dining", "study", "closet", "storage"];
export const PACKAGES = {
  floor: { name: "New flooring", rooms: DRY, value: 0.045, shared: true },
  paint: { name: "Paint walls & ceiling", rooms: DRY, value: 0.035, shared: true },
  lights: { name: "Lighting & sockets", rooms: DRY, value: 0.012, shared: true },
  door: { name: "New interior door", rooms: ["bedroom", "bathroom", "wc", "utility", "study", "closet", "storage"], value: 0.003 },
  kitchen: { name: "New kitchen", rooms: ["kitchen"], value: 0.1, group: "kitchen" },
  refresh: { name: "Kitchen refresh (doors & worktop)", rooms: ["kitchen"], value: 0.035, group: "kitchen" },
  bathroom: { name: "Full bathroom renovation", rooms: ["bathroom"], value: 0.09, group: "bath", wet: true },
  wc: { name: "Full WC renovation", rooms: ["wc"], value: 0.03, group: "bath", wet: true },
  fixtures: { name: "New fixtures only", rooms: ["bathroom", "wc"], value: 0.025, small: 0.01, group: "bath", wet: true },
  utility: { name: "Full utility room renovation", rooms: ["utility"], value: 0.03, wet: true },
  fitted: { name: "Fitted rails & shelves", rooms: ["closet", "storage"], value: 0.006 },
  sauna: { name: "Renew sauna", rooms: ["sauna"], value: 0.012, wet: true },
  balcony: { name: "Balcony floor", rooms: ["balcony"], value: 0.008 },
};

const TIER_VALUE = { budget: 0.8, mid: 1, premium: 1.18 };
const CONDITION_VALUE = { poor: 1.2, fair: 1, satisfactory: 0.8, good: 0.5 };
const round1 = (n) => Math.round(n * 10) / 10;

export const packagesFor = (room) => Object.entries(PACKAGES).filter(([, p]) => p.rooms.includes(room.type)).map(([id]) => id);

// Which picked material decides the quality level of a price line.
const PRICED_BY = {
  "kitchen.cabinets": "fronts", "kitchen.refresh": "fronts", "kitchen.countertop": "counter", "kitchen.backsplash": "splash",
  "bathroom.wall_tiling": "wetWall", "bathroom.floor_tiling": "wetFloor", "bathroom.fixtures": "fittings", "doors.interior": "door",
  "wc.fixtures": "fittings", "utility.cabinets": "fronts",
  "sauna.panelling": "saunaWood", "sauna.benches": "saunaWood", "balcony.floor": "deck",
};

/** The appliance lines for one room's appliances, skipping the ones being kept. */
function applianceLines(room, project, kitchenTier) {
  const out = [];
  for (const [slot, appliance] of Object.entries(APPLIANCES)) {
    if (!standsIn(appliance, room)) continue;
    const id = applianceFor(project, slot, kitchenTier);
    // A freestanding cooker already has its own hob.
    if (slot === "hob" && applianceFor(project, "oven", kitchenTier) === "cooker") continue;
    if (id !== "keep" && appliance.options.some((o) => o.id === id)) out.push([applianceCode(slot, id), 1, "mid"]);
  }
  return out;
}

/** Turn one renovation package in one room into priced quantities, using the room's geometry. Rows are [price code, quantity, level]. */
export function packageLines(room, pkg, tier, project = { style: "nordic" }) {
  const { floor, wall } = roomMetrics(room);
  const run = round1(Math.min(3.6, Math.max(1.8, Math.max(room.w, room.d) - 0.3)));
  const q = (code, qty) => {
    const part = PRICED_BY[code];
    let level = part ? finish(project, room.id, part, tier)?.tier || tier : tier;
    // The basin cabinet and the taps are one set: the dearer of the two sets the level.
    if (["bathroom.fixtures", "wc.fixtures"].includes(code) && finish(project, room.id, "vanity", tier)?.tier === "premium") level = "premium";
    return [code, round1(qty), level];
  };
  switch (pkg) {
    case "floor": {
      const material = finish(project, room.id, "floor", tier);
      return [q("flooring.removal", floor), [material.code, round1(floor), material.tier]];
    }
    case "paint":
      return [q("walls.paint", wall), q("walls.ceiling", floor)];
    case "lights":
      return [q("electrical.light", floor > 14 ? 2 : 1), q("electrical.socket", room.type === "living" ? 2 : 1)];
    case "door":
      return [q("doors.interior", 1)];
    case "kitchen":
      return [q("kitchen.demolition", 1), q("kitchen.cabinets", run), q("kitchen.countertop", run), q("kitchen.sink", 1), q("kitchen.backsplash", run * 0.6), ...applianceLines(room, project, tier)];
    case "refresh":
      return [q("kitchen.refresh", run), q("kitchen.countertop", run)];
    case "bathroom":
      return [
        q("bathroom.demolition", floor), q("bathroom.waterproofing", floor + wall), q("bathroom.floor_tiling", floor), q("bathroom.wall_tiling", wall),
        q("bathroom.ceiling", floor), q("bathroom.fixtures", 1), q("bathroom.plumbing", 1), q("bathroom.electrical", 1), q("bathroom.ventilation", 1),
        ...(tier === "budget" ? [] : [q("bathroom.floor_heating", floor)]),
      ];
    case "wc":
      return [
        q("bathroom.demolition", floor), q("bathroom.waterproofing", floor), q("bathroom.floor_tiling", floor), q("bathroom.wall_tiling", wall),
        q("bathroom.ceiling", floor), q("wc.fixtures", 1), q("wc.plumbing", 1), q("bathroom.ventilation", 1), q("electrical.light", 1),
      ];
    case "fixtures":
      return [q(room.type === "wc" ? "wc.fixtures" : "bathroom.fixtures", 1), q("bathroom.ventilation", 1)];
    case "utility":
      return [
        q("bathroom.demolition", floor), q("bathroom.waterproofing", floor), q("bathroom.floor_tiling", floor), q("bathroom.wall_tiling", wall), q("bathroom.ceiling", floor),
        q("utility.cabinets", round1(Math.min(2.4, Math.max(room.w, room.d) * 0.6))), q("utility.plumbing", 1), q("bathroom.electrical", 1), q("bathroom.ventilation", 1),
      ];
    case "fitted":
      return [q("storage.fitted", round1(Math.max(1, Math.min(4, room.w + room.d - 1))))];
    case "sauna":
      return [q("sauna.heater", 1), q("sauna.panelling", wall + floor), q("sauna.benches", 1), q("sauna.door", 1)];
    case "balcony":
      return [q("balcony.floor", floor)];
    default:
      return [];
  }
}

/** A price you typed (a number) or one you accepted from a web check ({v, source, url, date}). */
export function unitPrice(code, tier, overrides = {}) {
  const custom = overrides[code]?.[ITEMS[code].flat ? "mid" : tier];
  if (custom !== undefined) {
    const { v, source = "Your price", url, date } = typeof custom === "object" ? custom : { v: custom };
    return { low: v, high: v, typical: v, source, url, date, custom: true };
  }
  const [low, high] = ITEMS[code][tier];
  return { low, high, typical: (low + high) / 2, source: PRICE_SOURCE, custom: false };
}

function priceLines(lines, fallbackTier, overrides) {
  return lines.map(([code, qty, tier = fallbackTier]) => {
    const item = ITEMS[code];
    const p = unitPrice(code, tier, overrides);
    return { code, name: item.name, unit: item.unit, qty, tier, unitPrice: p.typical, total: qty * p.typical, low: qty * p.low, high: qty * p.high, labor: qty * p.typical * item.labor, cert: item.cert || null, notice: !!item.notice, source: p.source };
  });
}

const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const totals = (lines) => ({ total: sum(lines, "total"), low: sum(lines, "low"), high: sum(lines, "high"), labor: sum(lines, "labor") });

/** Cost of everything switched on, plus the automatic whole-job items. All excluding VAT. */
export function estimate(project, layout, overrides = {}, today = null) {
  const groups = [];
  const add = (room, pkg, tier, name, rows) => {
    const lines = priceLines(rows, tier, overrides);
    groups.push({ roomId: room?.id ?? null, roomName: room?.name ?? "Layout changes", pkg, tier, name, lines, ...totals(lines) });
  };
  for (const room of layout.rooms) {
    const scope = project.scope[room.id] || {};
    for (const [pkg, tier] of Object.entries(scope))
      if (PACKAGES[pkg]?.rooms.includes(room.type)) add(room, pkg, tier, PACKAGES[pkg].name, packageLines(room, pkg, tier, project));
    // Appliances picked without a whole new kitchen.
    if (!(room.type === "kitchen" && scope.kitchen)) {
      const picked = applianceLines(room, project, null);
      if (picked.length) add(room, "appliances", "mid", "New appliances", picked);
    }
  }
  const diff = today && project.planAfter ? layoutDiff(today, layout) : null;
  if (diff && (diff.removed > 0.05 || diff.added > 0.05 || diff.newWet.length)) {
    const rows = [];
    if (diff.removed > 0.05) rows.push(["walls.demolish", round1(diff.removed * WALL_H)], ["walls.survey", 1]);
    if (diff.added > 0.05) rows.push(["walls.build", round1(diff.added * WALL_H)]);
    if (diff.newWet.length) rows.push(["wet.new_drain", diff.newWet.length]);
    add(null, "layout", "mid", "Walls moved", rows);
  }
  const auto = [];
  if (groups.length) {
    const demolishes = groups.some((g) => ["floor", "kitchen", "bathroom", "wc", "utility", "sauna", "layout"].includes(g.pkg));
    if (project.buildYear < 1994 && demolishes) auto.push(["general.asbestos", 1]);
    if (groups.some((g) => g.pkg !== "appliances")) auto.push(["general.waste", 1], ["general.cleaning", project.area]);
  }
  const autoLines = priceLines(auto, "mid", overrides);
  const all = [...groups.flatMap((g) => g.lines), ...autoLines];
  return {
    groups,
    diff,
    auto: { lines: autoLines, ...totals(autoLines) },
    lines: all,
    ...totals(all),
    certs: [...new Set(all.map((l) => l.cert).filter(Boolean))],
    noticeCount: all.filter((l) => l.notice).length,
  };
}

export const pipeRenovationSoon = (project, year) => (project.pts || []).some((m) => m.kind === "pipe" && m.year >= year && m.year <= year + 3);

/** Value a renovation package adds to the sale price. An assumption, shown as such in the UI. */
export function packageValue(project, layout, room, pkg, tier, year) {
  const def = PACKAGES[pkg];
  let share = 1;
  if (def.shared) {
    const dry = layout.rooms.filter((r) => def.rooms.includes(r.type));
    share = areaOf(room) / dry.reduce((s, r) => s + areaOf(r), 0);
  }
  // Hand-picked materials shift the value the same way they shift the quality.
  const picks = Object.keys(PARTS).filter((part) => project.finishes?.[room.id]?.[part] !== undefined && PARTS[part].packages.includes(pkg) && PARTS[part].table[project.finishes[room.id][part]]?.code);
  const quality = picks.length ? picks.reduce((sum, part) => sum + TIER_VALUE[PARTS[part].table[project.finishes[room.id][part]].tier], 0) / picks.length : TIER_VALUE[tier];
  let value = project.market.asIs * ((room.type === "wc" && def.small) || def.value) * share * quality * (CONDITION_VALUE[project.condition] ?? 1);
  if (def.wet && pipeRenovationSoon(project, year)) value *= 0.3;
  return value;
}

export function valuation(project, layout, year) {
  let uplift = 0;
  for (const room of layout.rooms)
    for (const [pkg, tier] of Object.entries(project.scope[room.id] || {}))
      if (PACKAGES[pkg]?.rooms.includes(room.type)) uplift += packageValue(project, layout, room, pkg, tier, year);
  // New appliances without a new kitchen: assumed to add a little under what they cost.
  for (const room of layout.rooms)
    if (!(room.type === "kitchen" && project.scope[room.id]?.kitchen))
      for (const [code] of applianceLines(room, project, null)) uplift += unitPrice(code, "mid").typical * 0.6;
  const ceiling = Math.max(project.market.asIs, project.market.ceilingPerM2 * project.area);
  const uncapped = project.market.asIs + uplift;
  const modelled = Math.min(uncapped, ceiling);
  const override = project.deal.saleOverride;
  return { asIs: project.market.asIs, uplift, ceiling, capped: uncapped > ceiling + 1, modelled, sale: override ?? modelled, overridden: override != null };
}

const pct = (v) => v / 100;

export function capitalIncomeTax(gain) {
  if (gain <= 0) return 0;
  return Math.min(gain, 30000) * pct(RATES.capitalLow.value) + Math.max(0, gain - 30000) * pct(RATES.capitalHigh.value);
}

/** One scenario. renoExVat is the renovation before VAT and contingency. */
export function analyzeDeal(project, { sale, renoExVat, months, rate, contingency = 0.1, price }) {
  const d = project.deal;
  const isShare = project.ownership !== "real";
  const purchase = price ?? d.price;
  const debt = isShare ? d.debtShare : 0;
  const transferRate = pct(isShare ? RATES.transferShare.value : RATES.transferReal.value);
  const transferTax = (purchase + debt) * transferRate;
  const acquisition = purchase + debt + transferTax + d.otherBuy;
  const vat = pct(RATES.vat.value);
  const renovation = renoExVat * (1 + contingency) * (1 + vat);
  const loan = purchase * pct(d.ltv);
  const vastike = (d.hoitovastike + (isShare ? d.rahoitusvastike : 0)) * months;
  const utilities = d.utilities * months;
  const interest = (loan * pct(rate) * months) / 12;
  const holding = vastike + utilities + interest + (loan > 0 ? d.loanFee : 0);
  const agent = sale * pct(d.agentPct) * (1 + vat);
  const selling = agent + d.otherSell;
  const totalCost = acquisition + renovation + holding + selling;
  const profitBeforeTax = sale - totalCost;

  let tax;
  if (d.taxProfile === "individual") {
    const deductible = Math.max(acquisition + renovation + selling, sale * pct(RATES.presumption.value));
    tax = capitalIncomeTax(sale - deductible);
  } else tax = Math.max(0, profitBeforeTax) * pct(RATES.corporate.value);

  const profit = profitBeforeTax - tax;
  const equity = purchase + transferTax + d.otherBuy + renovation + holding - loan;
  const roi = totalCost > 0 ? profit / totalCost : 0;
  return {
    purchase, debt, transferTax, otherBuy: d.otherBuy, acquisition, renovation, vastike, utilities, interest, loanFee: loan > 0 ? d.loanFee : 0, holding,
    agent, selling, sale, loan, totalCost, profitBeforeTax, tax, profit, equity, roi, months,
    roe: equity > 0 ? profit / equity : 0,
    annualRoi: months > 0 && roi > -1 ? Math.pow(1 + roi, 12 / months) - 1 : roi,
    breakEven: (totalCost - agent) / (1 - pct(d.agentPct) * (1 + vat)),
  };
}

/** Highest price you can pay and still reach the target ROI in the expected case. */
export function maxOffer(project, inputs, targetRoi) {
  let lo = 0;
  let hi = inputs.sale;
  if (analyzeDeal(project, { ...inputs, price: lo }).roi < targetRoi) return 0;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (analyzeDeal(project, { ...inputs, price: mid }).roi >= targetRoi) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 100) * 100;
}

/** Everything the UI needs about a project, computed once. */
export function analyze(project, layout, overrides = {}, year = new Date().getFullYear(), today = null) {
  const est = estimate(project, layout, overrides, today);
  const val = valuation(project, layout, year);
  const d = project.deal;
  const base = { sale: val.sale, renoExVat: est.total, months: d.months, rate: d.rate };
  const scenarios = {
    worst: analyzeDeal(project, { sale: val.sale * 0.92, renoExVat: est.high, months: d.months + 3, rate: d.rate + 1, contingency: 0.15 }),
    expected: analyzeDeal(project, base),
    best: analyzeDeal(project, { sale: val.sale * 1.05, renoExVat: est.low, months: Math.max(1, d.months - 1), rate: Math.max(0, d.rate - 0.5), contingency: 0.05 }),
  };
  const a = project.actual;
  const actual = a ? analyzeDeal(project, { sale: a.sale, renoExVat: a.reno, months: a.months, rate: d.rate, contingency: 0, price: a.purchase }) : null;
  const result = { est, val, base, scenarios, expected: scenarios.expected, actual };
  result.risks = risks(project, result, year);
  return result;
}

/** What each possible renovation costs and adds, for the "what pays off" view. */
export function payoff(project, layout, overrides = {}, year = new Date().getFullYear()) {
  const vat = 1 + pct(RATES.vat.value);
  const rows = [];
  for (const room of layout.rooms)
    for (const pkg of packagesFor(room)) {
      const active = project.scope[room.id]?.[pkg];
      const tier = active || "mid";
      const cost = priceLines(packageLines(room, pkg, tier, project), tier, overrides).reduce((s, l) => s + l.total, 0) * vat;
      const value = packageValue(project, layout, room, pkg, tier, year);
      rows.push({ roomId: room.id, roomName: room.name, pkg, tier, name: PACKAGES[pkg].name, active: !!active, cost, value, net: value - cost, roi: cost ? (value - cost) / cost : 0 });
    }
  return rows.sort((a, b) => b.roi - a.roi);
}

const MAINTENANCE = { pipe: "Pipe renovation (putkiremontti)", facade: "Facade renovation", roof: "Roof renovation", windows: "Window renovation" };
export const maintenanceName = (kind) => MAINTENANCE[kind] || kind;

export function risks(project, result, year) {
  const out = [];
  const add = (severity, title, detail) => out.push({ severity, title, detail });
  const isShare = project.ownership !== "real";
  for (const m of project.pts || []) {
    if (m.year < year || m.year > year + 5) continue;
    const share = Math.round(m.perM2 * project.area);
    add(m.kind === "windows" ? "medium" : "high", `${maintenanceName(m.kind)} planned for ${m.year}`, `Your share is about €${share.toLocaleString("en-US")}. Buyers will price this in. Source: ${m.source}.`);
  }
  if (isShare && !project.lastPipe && year - project.buildYear >= 45 && !(project.pts || []).some((m) => m.kind === "pipe"))
    add("high", "Pipe renovation may be due", `The building is ${year - project.buildYear} years old with no pipe renovation on record. Ask the isännöitsijä.`);
  if (pipeRenovationSoon(project, year) && Object.values(project.scope).some((s) => s.bathroom || s.fixtures || s.sauna || s.wc || s.utility))
    add("high", "Bathroom work would be redone by the pipe renovation", "The housing company will open the wet rooms soon, so the model counts only 30 % of the added value.");
  const diff = result.est.diff;
  if (diff?.removed > 0.05) add("high", "Removing walls needs approval", `${diff.removed.toFixed(1)} m of wall comes out. A structural check and the housing company's permission come first; some walls carry the building and stay.`);
  if (diff?.newWet.length) add("high", `New ${diff.newWet.map((r) => r.name).join(" and ")} needs water, a drain and exhaust air`, "The housing company decides whether new wet rooms are allowed and where the drains can run. Ask before you buy. The estimate has a provisional sum for the pipes.");
  if (diff?.wet.length) add("high", `${diff.wet.map((r) => r.name).join(" and ")} moved or resized`, "Moving wet rooms is often refused. It needs approval, new waterproofing and usually new drains, which may not be possible.");
  if (diff?.kitchen.length) add("medium", "Kitchen moved", "Water and drain runs have to follow. Ask a plumber before counting on it.");
  if (project.buildYear < 1994) add("medium", "Asbestos survey required", `Built ${project.buildYear}. Survey before demolishing floors, walls or wet rooms.`);
  if (isShare && result.est.noticeCount > 0)
    add("info", "Renovation notice (muutostyöilmoitus)", "Notify the housing company in writing before work on wet rooms, plumbing, electrics or structures.");
  if (result.val.capped) add("medium", "Renovating above what the area pays", `Comparable homes top out near €${Math.round(project.market.ceilingPerM2).toLocaleString("en-US")}/m², so extra work adds no value.`);
  const debtRatio = project.deal.debtShare / (project.deal.price + project.deal.debtShare || 1);
  if (isShare && debtRatio > 0.3) add("medium", "High debt share", `The company loan share is ${Math.round(debtRatio * 100)} % of the debt-free price.`);
  if (project.deal.taxProfile === "individual") add("medium", "Flipping can be taxed as business income", "If you do this regularly as a private person, ask a tax advisor.");
  if (result.expected.profit < 0) add("high", "Loses money at this price", "Lower the offer or cut the renovation scope.");
  else if (result.scenarios.worst.profit < 0) add("medium", "Worst case loses money", "Check you can absorb it.");
  const order = { high: 0, medium: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

export const currentTier = (scope) => {
  const tiers = new Set(Object.values(scope).flatMap((room) => Object.values(room)));
  return tiers.size === 1 ? [...tiers][0] : tiers.size ? "mixed" : null;
};

/** The same work at one level throughout, with hand-picked materials and appliances cleared. */
export const atTier = (project, tier) => ({
  ...project,
  scope: Object.fromEntries(Object.entries(project.scope).map(([room, packages]) => [room, Object.fromEntries(Object.keys(packages).map((pkg) => [pkg, tier]))])),
  finishes: Object.fromEntries(Object.entries(project.finishes || {}).map(([room, picks]) => [room, Object.fromEntries(Object.entries(picks).filter(([part]) => ["wall", "accent", "fabric", "wood"].includes(part)))])),
  appliances: {},
});

/** Turn a package on or off, keeping exclusive groups (new kitchen vs refresh) consistent. */
export function setPackage(scope, roomId, pkg, tier) {
  const room = { ...(scope[roomId] || {}) };
  if (!tier || tier === "off") delete room[pkg];
  else {
    const group = PACKAGES[pkg].group;
    if (group) for (const other of Object.keys(room)) if (PACKAGES[other].group === group) delete room[other];
    room[pkg] = tier;
  }
  return { ...scope, [roomId]: room };
}
