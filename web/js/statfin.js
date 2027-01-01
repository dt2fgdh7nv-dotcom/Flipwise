// Official sale prices near a home, from Statistics Finland's open data (pure; the figures are in statfin-data.js).
import data from "./statfin-data.js";
import { parseLayout } from "./layout.js";

export const STATFIN = { name: "Statistics Finland", url: "https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__ashi/", fetched: data.fetched };
const KINDS = ["one-room flats", "two-room flats", "flats with three rooms or more", "terraced houses"];
// Assumptions used when the official average is turned into figures for one home.
export const BELOW_AVERAGE = 0.08, TOP_ABOVE_AVERAGE = 0.2;

const cityKey = (city) => (["Espoo", "Kauniainen"].includes(city) ? "Espoo-Kauniainen" : city);

/** Average price per m² of similar old homes in the postal code, moved to the latest quarter. Null when nothing is published. */
export function officialPrice(p) {
  const kind = p.type === "rowhouse" ? 3 : Math.min(2, parseLayout(p.layout).bedrooms);
  let row = data.areas[p.postal]?.[kind + 1], place = row && `${p.postal} ${data.areas[p.postal][0]}`;
  if (!row && /^\d{5}$/.test(p.postal || "")) {
    // Too few sales here: take the postal codes that share the first three digits, weighted by sales.
    const near = Object.entries(data.areas).filter(([code, a]) => code.startsWith(p.postal.slice(0, 3)) && a[kind + 1]).map(([, a]) => a[kind + 1]);
    const sales = near.reduce((n, r) => n + r[1], 0);
    if (sales) {
      row = [near.reduce((sum, r) => sum + r[0] * r[1], 0) / sales, sales, Math.max(...near.map((r) => r[2]))];
      place = `postal codes ${p.postal.slice(0, 3)}xx`;
    }
  }
  if (!row) return null;
  const [average, sales, year] = row;
  const [index, quarter] = data.index[cityKey(p.city)] || data.index["WHOLE COUNTRY"];
  const moved = year === 2025 ? index / 100 : 1;
  return {
    perM2: Math.round(average * moved), average: Math.round(average), sales, year, place, kind: KINDS[kind],
    change: Math.round((moved - 1) * 1000) / 10, quarter: moved === 1 ? null : quarter,
    few: sales < 20, spread: data.cities[cityKey(p.city)]?.[p.type === "rowhouse" ? "rowhouse" : "apartment"] || null,
  };
}

/** Market figures for a home that needs renovation, built from the official average and two stated assumptions. */
export function officialMarket(p) {
  const o = officialPrice(p);
  return o && {
    asIs: Math.round((o.perM2 * (1 - BELOW_AVERAGE) * p.area) / 1000) * 1000,
    ceilingPerM2: Math.round((o.perM2 * (1 + TOP_ABOVE_AVERAGE)) / 10) * 10,
    source: `Statistics Finland, ${o.kind} in ${o.place}, ${o.year}${o.quarter ? ` moved to ${o.quarter}` : ""}`,
    url: STATFIN.url,
    date: STATFIN.fetched,
  };
}
