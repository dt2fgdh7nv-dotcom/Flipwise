// Checking prices and market levels against the web. Claude searches; the user reviews and accepts.
import { ITEMS, TIER_LABEL } from "./catalog.js";
import { RATES, unitPrice } from "./engine.js";

const vat = () => 1 + RATES.vat.value / 100;
export const https = (url) => /^https:\/\/[^\s"<>]+$/i.test(url || "");
export const today = () => new Date().toISOString().slice(0, 10);
const month = () => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(new Date());

export const GROUPS = {
  plan: { label: "Everything in this plan" },
  kitchen: { label: "Kitchen and its appliances", match: /^(kitchen\.|appliance\.(fridge|oven|hob|hood|dishwasher|microwave))/ },
  bathroom: { label: "Bathroom and laundry", match: /^(bathroom\.|appliance\.(washer|dryer))/ },
  surfaces: { label: "Floors, walls and doors", match: /^(flooring|walls|doors)\./ },
  other: { label: "Sauna, balcony and the rest", match: /^(sauna|balcony|electrical|general)\./ },
};

/** The price lines to check, as {id, code, tier}. At most 45, so one request can cover them. */
export function wanted(group, estimate) {
  const rows = group === "plan"
    ? estimate.lines.map((l) => [l.code, ITEMS[l.code].flat ? "mid" : l.tier])
    : Object.keys(ITEMS).filter((code) => GROUPS[group].match.test(code)).flatMap((code) => (ITEMS[code].flat ? [[code, "mid"]] : [[code, "mid"], [code, "budget"], [code, "premium"]]));
  const unique = new Map(rows.map(([code, tier]) => [`${code}|${tier}`, { id: `${code}|${tier}`, code, tier }]));
  return [...unique.values()].slice(0, 45);
}

export function pricePrompt(rows, overrides) {
  const list = rows.map(({ id, code, tier }) => {
    const item = ITEMS[code];
    const now = Math.round(unitPrice(code, tier, overrides).typical * vat());
    return `${id} | ${item.name} (${item.fi}) | per ${item.unit} | ${item.flat ? "this product" : `${TIER_LABEL[tier]} quality`} | current estimate ${now} EUR`;
  });
  return `You are checking renovation and appliance prices in Finland (Helsinki area), ${month()}.
Search the web for current Finnish prices: retailers (for example K-Rauta, Bauhaus, Gigantti, Power, Puuilo, Netrauta) and contractor price guides. For each line give the typical price INCLUDING VAT for the unit shown, covering materials and normal installation (for appliances: the product and basic installation).

${list.join("\n")}

Reply with only JSON: {"prices": [{"id": "the id exactly", "price": number, "url": "https://page that supports it", "source": "site name", "note": "a few words"}]}
Include a line only if you actually found a page that supports it. Leave out the rest. Never guess or invent a URL.`;
}

/** Turn the reply into reviewable changes. Anything without a real link is dropped. */
export function priceChanges(reply, rows, overrides) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const seen = new Set();
  return (Array.isArray(reply?.prices) ? reply.prices : []).flatMap((p) => {
    const row = byId.get(p?.id);
    const price = Number(p?.price);
    if (!row || seen.has(row.id) || !Number.isFinite(price) || price <= 0 || !https(p.url)) return [];
    seen.add(row.id);
    const old = unitPrice(row.code, row.tier, overrides).typical;
    const next = Math.round((price / vat()) * 100) / 100;
    const far = next > old * 2.5 || next < old * 0.4;
    return [{ ...row, name: ITEMS[row.code].name, old: old * vat(), next: price, value: next, url: p.url, source: String(p.source || new URL(p.url).hostname).slice(0, 60), note: String(p.note || "").slice(0, 120), far, use: !far }];
  });
}

export function applyPrices(overrides, changes) {
  const prices = { ...overrides };
  for (const c of changes.filter((c) => c.use)) prices[c.code] = { ...prices[c.code], [c.tier]: { v: c.value, source: c.source, url: c.url, date: today() } };
  return prices;
}

/** One line saying where the renovation prices in an estimate come from. */
export function priceNote(lines, overrides) {
  const used = new Map(lines.map((x) => [`${x.code}|${ITEMS[x.code].flat ? "mid" : x.tier}`, x]));
  let web = 0, own = 0, latest = "";
  for (const line of used.values()) {
    const saved = overrides[line.code]?.[ITEMS[line.code].flat ? "mid" : line.tier];
    if (saved === undefined) continue;
    if (saved?.url) {
      web++;
      if (saved.date > latest) latest = saved.date;
    } else own++;
  }
  const parts = [web && `${web} checked on the web (latest ${latest})`, own && `${own} your own`].filter(Boolean);
  return parts.length ? `Renovation prices: ${parts.join(", ")}, the rest provisional estimates` : "Renovation prices: provisional estimates";
}

export function marketPrompt(p) {
  return `Search the web for current debt-free sale or asking prices per square metre of ${p.type === "rowhouse" ? "rowhouses" : "apartments"} in ${[p.district, p.city, p.postal].filter(Boolean).join(", ")}, Finland, ${month()}. The home is ${p.area} m², ${p.layout}, built ${p.buildYear}.
I need: (1) a typical figure for an older home in ordinary or worn condition, (2) a typical figure for a recently renovated one. Prefer official statistics (Tilastokeskus) and market reviews from Finnish estate agencies and listing sites.
Reply with only JSON: {"asIsPerM2": number or null, "renovatedPerM2": number or null, "period": "the period the figures are from", "note": "one sentence on how reliable this is", "sources": [{"url": "https://...", "title": "..."}]}
Use null when you cannot find a figure. Never invent figures or URLs.`;
}

export function marketResult(reply, project) {
  const sane = (n) => (Number.isFinite(Number(n)) && Number(n) > 300 && Number(n) < 30000 ? Math.round(Number(n)) : null);
  const sources = (Array.isArray(reply?.sources) ? reply.sources : []).filter((x) => https(x?.url)).slice(0, 4).map((x) => ({ url: x.url, title: String(x.title || new URL(x.url).hostname).slice(0, 80) }));
  const asIsPerM2 = sane(reply?.asIsPerM2), renovatedPerM2 = sane(reply?.renovatedPerM2);
  if (!sources.length || (!asIsPerM2 && !renovatedPerM2)) return null;
  return {
    asIsPerM2, renovatedPerM2, sources,
    asIs: asIsPerM2 ? Math.round((asIsPerM2 * project.area) / 1000) * 1000 : null,
    period: String(reply.period || "").slice(0, 40), note: String(reply.note || "").slice(0, 200),
  };
}
