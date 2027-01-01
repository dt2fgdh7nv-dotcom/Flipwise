// Demo portfolio. Every address, company, sale and figure here is fictional.
import { officialMarket } from "./statfin.js";
import { afterPlan } from "./layout.js";
import { PACKAGES, packagesFor, setPackage } from "./engine.js";

const DEAL = { debtShare: 0, rahoitusvastike: 0, utilities: 60, otherBuy: 600, otherSell: 1600, agentPct: 3, ltv: 60, loanFee: 900, rate: 5.5, months: 5, taxProfile: "company", saleOverride: null };

/** Scope that applies the given packages (in one tier) to every room that takes them. */
export function scopeFor(project, packages, tier = "mid") {
  let scope = {};
  for (const room of afterPlan(project).rooms)
    for (const pkg of packagesFor(room)) if (packages.includes(pkg)) scope = setPackage(scope, room.id, pkg, tier);
  return scope;
}

function demo(p, packages, tier) {
  return { ...p, demo: true, scope: scopeFor(p, packages, tier), style: p.style || "nordic" };
}

export const DEFAULT_PACKAGES = ["floor", "paint", "lights", "kitchen", "bathroom", "wc", "utility", "door"].filter((p) => PACKAGES[p]);

export function demoProjects() {
  return [
    demo(
      {
        id: "kallio", name: "Kallio 2h+k", street: "Esimerkkikatu 21 B 34", district: "Kallio", city: "Helsinki", postal: "00530",
        type: "apartment", ownership: "share", area: 48.5, layout: "2h+k", sauna: false, balcony: false, buildYear: 1938, floor: "4/6", condition: "fair", status: "analyzing",
        deal: { ...DEAL, price: 215000, debtShare: 4800, hoitovastike: 238, rahoitusvastike: 46 },
        market: { asIs: 240000, ceilingPerM2: 6600, source: "Demo comparable sales (fictional)", date: "2026-12-10" },
        comps: [
          { street: "Esimerkkikatu 5", area: 52, price: 338000, date: "2026-10-14" },
          { street: "Demotie 2", area: 34.5, price: 199000, date: "2026-09-02" },
          { street: "Esimerkkikatu 30", area: 46, price: 295000, date: "2026-08-20" },
          { street: "Mallikatu 8", area: 55.5, price: 279000, date: "2026-07-11" },
        ],
        pts: [
          { kind: "facade", year: 2028, perM2: 450, source: "PTS 2026–2035 (demo), p. 3" },
          { kind: "windows", year: 2030, perM2: 250, source: "PTS 2026–2035 (demo), p. 3" },
        ],
        lastPipe: 2011,
      },
      ["floor", "paint", "lights", "kitchen", "bathroom"],
    ),
    demo(
      {
        id: "porvoo", name: "Porvoo rowhouse 4h+k+s", street: "Esimerkkitie 12 C 5", district: "Näsi", city: "Porvoo", postal: "06100",
        type: "rowhouse", ownership: "share", area: 92, layout: "4h+k+s", sauna: true, balcony: false, buildYear: 1979, floor: "1/2", condition: "satisfactory", status: "lead",
        deal: { ...DEAL, price: 159000, hoitovastike: 350, utilities: 120, otherBuy: 800, otherSell: 1500, agentPct: 3.2, months: 6 },
        market: { asIs: 168000, ceilingPerM2: 2700, source: "Demo comparable sales (fictional)", date: "2026-11-28" },
        comps: [
          { street: "Demopolku 3", area: 89, price: 239000, date: "2026-09-15" },
          { street: "Esimerkkitie 4", area: 76, price: 172000, date: "2026-06-02" },
          { street: "Demopolku 11", area: 91, price: 249000, date: "2026-11-03" },
        ],
        pts: [
          { kind: "pipe", year: 2028, perM2: 650, source: "PTS 2025 (demo), p. 2" },
          { kind: "roof", year: 2031, perM2: 120, source: "PTS 2025 (demo), p. 2" },
        ],
        lastPipe: null,
      },
      ["floor", "paint", "kitchen"],
      "budget",
    ),
    demo(
      {
        id: "leppavaara", name: "Leppävaara 1h+kk", street: "Demopiha 7 A 12", district: "Leppävaara", city: "Espoo", postal: "02600",
        type: "apartment", ownership: "share", area: 32, layout: "1h+kk", sauna: false, balcony: true, buildYear: 1986, floor: "2/5", condition: "fair", status: "renovating",
        deal: { ...DEAL, price: 114000, debtShare: 3500, hoitovastike: 164, rahoitusvastike: 28, utilities: 45, otherSell: 1200, months: 4 },
        market: { asIs: 134000, ceilingPerM2: 5400, source: "Demo comparable sales (fictional)", date: "2026-12-02" },
        comps: [
          { street: "Demopiha 3", area: 31, price: 171000, date: "2026-11-11" },
          { street: "Mallitori 2", area: 35.5, price: 162000, date: "2026-08-30" },
        ],
        pts: [{ kind: "roof", year: 2030, perM2: 110, source: "PTS 2026 (demo), p. 4" }],
        lastPipe: null,
      },
      ["floor", "paint", "refresh", "fixtures"],
    ),
    demo(
      {
        id: "tikkurila", name: "Tikkurila 3h+k", street: "Mallikuja 4 A 9", district: "Tikkurila", city: "Vantaa", postal: "01300",
        type: "apartment", ownership: "share", area: 71, layout: "3h+k", sauna: false, balcony: true, buildYear: 1972, floor: "3/4", condition: "poor", status: "sold",
        deal: { ...DEAL, price: 152000, debtShare: 21500, hoitovastike: 305, rahoitusvastike: 220, utilities: 70, otherBuy: 700, agentPct: 2.8, loanFee: 800, rate: 5, months: 6 },
        market: { asIs: 200000, ceilingPerM2: 3800, source: "Demo comparable sales (fictional)", date: "2026-02-18" },
        comps: [
          { street: "Mallikuja 8", area: 72, price: 262000, date: "2026-01-20" },
          { street: "Demokuja 1", area: 70.5, price: 228000, date: "2025-11-05" },
        ],
        pts: [{ kind: "windows", year: 2029, perM2: 180, source: "PTS 2025 (demo), p. 5" }],
        lastPipe: 2019,
        actual: { purchase: 152000, reno: 28900, months: 6.5, sale: 259500 },
      },
      ["floor", "paint", "kitchen", "lights", "door", "balcony"],
    ),
  ];
}

/** A new project from the "New property" form, with transparent starting assumptions. */
export function newProject(form) {
  const debt = form.ownership === "real" ? 0 : form.debtShare;
  const debtFree = form.price + debt;
  const official = form.asIs ? null : officialMarket(form);
  const asIs = form.asIs || Math.round((debtFree * 1.06) / 1000) * 1000;
  const p = {
    id: `p${Date.now().toString(36)}`,
    name: form.name || `${form.district || form.city} ${form.layout}`,
    street: form.street || "", district: form.district || "", city: form.city || "Helsinki", postal: form.postal || "",
    type: form.type, ownership: form.ownership, area: form.area, layout: form.layout,
    sauna: /\+s\b/.test(form.layout), balcony: !!form.balcony, buildYear: form.buildYear, floor: "", condition: form.condition, status: "lead",
    deal: { ...DEAL, price: form.price, debtShare: debt, hoitovastike: form.hoitovastike, rahoitusvastike: form.rahoitusvastike || 0 },
    market: official || { asIs, ceilingPerM2: Math.round((asIs * 1.35) / form.area / 10) * 10, source: form.asIs ? "Your estimate" : "Assumption: 6 % above your price", date: new Date().toISOString().slice(0, 10) },
    comps: [], pts: [], lastPipe: null, style: "nordic",
  };
  p.scope = scopeFor(p, DEFAULT_PACKAGES);
  return p;
}
