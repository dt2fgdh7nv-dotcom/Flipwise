// Downloads official prices of old dwellings from Statistics Finland (CC BY 4.0) into web/js/statfin-data.js.
// Run again to refresh: npm run fetch:statfin. Behind a proxy, set NODE_USE_ENV_PROXY=1.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const API = "https://pxdata.stat.fi/PXWeb/api/v1/en/StatFin/ashi/";

async function table(id, pick) {
  const meta = await (await fetch(`${API}${id}.px`)).json();
  const query = meta.variables.map((v) => ({ code: v.code, selection: { filter: "item", values: pick[v.code.split("_")[0]]?.(v.values) ?? v.values } }));
  const response = await fetch(`${API}${id}.px`, { method: "POST", body: JSON.stringify({ query, response: { format: "json-stat2" } }) });
  if (!response.ok) throw new Error(`${id}: ${response.status} ${await response.text()}`);
  const data = await response.json();
  const axes = data.id.map((code) => Object.entries(data.dimension[code].category.index).sort((a, b) => a[1] - b[1]).map(([value]) => value));
  const read = (...keys) => {
    let at = 0;
    for (let i = 0; i < axes.length; i++) {
      const k = axes[i].indexOf(keys[i]);
      if (k < 0) return null;
      at = at * axes[i].length + k;
    }
    return data.value[at] ?? null;
  };
  const labels = (code) => data.dimension[data.id.find((d) => d.startsWith(code))].category.label;
  return { read, axes, labels, updated: data.updated?.slice(0, 10) };
}

// Yearly average by postal code; the newest year with a published figure for each kind of home.
const postal = await table("13mu", { timeperiod: (v) => v.slice(-3) });
const [years, codes, kinds, measures] = postal.axes;
const areas = {};
for (const code of codes) {
  const rows = kinds.map((kind) => {
    for (const year of [...years].reverse()) {
      const price = postal.read(year, code, kind, measures[0]);
      if (price) return [Math.round(price), postal.read(year, code, kind, measures[1]) ?? 0, Number(year)];
    }
    return 0;
  });
  if (rows.some(Boolean)) areas[code] = [postal.labels("postinumeroalue")[code].replace(/^\d+\s+/, "").replace(/\s*\([^)]*\)$/, ""), ...rows];
}

// Quarterly spread by city: lower quartile, median, upper quartile.
const spread = await table("15iv", {});
const [regions, types, rooms, quarters, quartiles] = spread.axes;
const cities = {};
for (const region of regions.filter((r) => /^\d{3}$/.test(r)))
  for (const type of types)
    for (const quarter of [...quarters].reverse()) {
      const q = quartiles.map((m) => spread.read(region, type, "00", quarter, m));
      if (q.every(Boolean)) {
        (cities[spread.labels("alue")[region].replace(/^\d+\s+/, "")] ??= {})[type === "1" ? "rowhouse" : "apartment"] = [...q.map(Math.round), quarter];
        break;
      }
    }

// How prices have moved since the yearly figures: average price by quarter.
const trend = await table("15is", { huoneluku: () => ["00"], contentscode: (v) => v.filter((c) => /indeksi_2025$/.test(c) && !/real/.test(c)).slice(0, 1) });
const index = {};
for (const region of trend.axes[0].filter((r) => /^(\d{3}|SSS|pks|msu)$/.test(r)))
  for (const quarter of [...trend.axes[3]].reverse()) {
    const value = trend.read(region, "0", "00", quarter, trend.axes[4][0]);
    if (value) { index[trend.labels("alue")[region].replace(/^\d+\s+/, "")] = [value, quarter]; break; }
  }

const out = { fetched: new Date().toISOString().slice(0, 10), updated: { postal: postal.updated, spread: spread.updated }, areas, cities, index };
await writeFile(fileURLToPath(new URL("../web/js/statfin-data.js", import.meta.url)),
  `// Statistics Finland, prices of old dwellings in housing companies (tables 13mu, 15iv, 15is). CC BY 4.0. Made by scripts/fetch-statfin.mjs.\nexport default ${JSON.stringify(out)};\n`);
console.log(`${Object.keys(areas).length} postal codes, ${Object.keys(cities).length} cities, fetched ${out.fetched}`);
