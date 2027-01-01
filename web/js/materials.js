// Every colour, material and appliance that can be picked. Pure data: the 3D code turns it into surfaces,
// the engine turns it into prices. Each material points at the price line and quality level it is billed at.

const table = (code, rows) =>
  Object.fromEntries(rows.map(([id, name, tier, color, extra = {}]) => [id, { id, name, tier, color, code, ...extra }]));

export const FLOORS = table("flooring.laminate", [
  ["laminate-grey", "Grey oak laminate", "budget", "#b5ab9c", { kind: "planks", rows: 15, rough: 0.55 }],
  ["laminate-light", "Light oak laminate", "budget", "#cdb48c", { kind: "planks", rows: 15, rough: 0.55 }],
  ["vinyl-oak", "Natural oak vinyl plank", "mid", "#c9a677", { code: "flooring.vinyl", kind: "planks", rows: 9, rough: 0.4 }],
  ["vinyl-smoked", "Smoked oak vinyl plank", "mid", "#77583e", { code: "flooring.vinyl", kind: "planks", rows: 9, rough: 0.4 }],
  ["parquet-oak", "Oak strip parquet", "mid", "#bd9160", { code: "flooring.parquet", kind: "planks", rows: 14, rough: 0.3 }],
  ["parquet-birch", "Birch parquet", "mid", "#dcc39a", { code: "flooring.parquet", kind: "planks", rows: 12, rough: 0.3 }],
  ["herring-oak", "Oak herringbone", "premium", "#b68a58", { code: "flooring.parquet", kind: "herringbone", rough: 0.28 }],
  ["herring-smoked", "Smoked oak herringbone", "premium", "#6f4b31", { code: "flooring.parquet", kind: "herringbone", rough: 0.28 }],
  ["walnut-wide", "Wide walnut plank", "premium", "#5e402c", { code: "flooring.parquet", kind: "planks", rows: 6, rough: 0.28 }],
  ["tile-grey", "Large grey floor tile", "mid", "#a9a9a4", { code: "flooring.tile", kind: "tile", n: 2, metres: 1.2, rough: 0.35 }],
  ["microcement", "Microcement", "premium", "#b9b3a8", { code: "flooring.microcement", kind: "cement", rough: 0.42 }],
]);

export const PAINTS = table("walls.paint", [
  ["chalk", "Chalk white", "mid", "#f4f3ef"], ["warm", "Warm white", "mid", "#f1ecdf"], ["greige", "Greige", "mid", "#d8d0c2"],
  ["sand", "Sand", "mid", "#d9c3a0"], ["blush", "Blush", "mid", "#d9b3a8"], ["clay", "Terracotta", "mid", "#b56a4a"],
  ["ochre", "Ochre", "mid", "#c99a3f"], ["sage", "Sage", "mid", "#a9bbae"], ["olive", "Olive", "mid", "#807a4c"],
  ["forest", "Forest green", "mid", "#4e6b58"], ["mist", "Mist blue", "mid", "#b7c6cf"], ["teal", "Deep teal", "mid", "#2f5358"],
  ["navy", "Navy", "mid", "#2b3a55"], ["slate", "Slate grey", "mid", "#5d656b"], ["charcoal", "Charcoal", "mid", "#34383a"],
]);

export const CABINETS = table("kitchen.cabinets", [
  ["white", "White matt", "budget", "#f4f3ee"], ["grey", "Light grey", "budget", "#c9cbc8"],
  ["warmwhite", "Warm white", "mid", "#ece6da"], ["cream", "Cream", "mid", "#e8dfc6"], ["sage", "Sage green", "mid", "#9fb0a1"],
  ["navy", "Navy", "mid", "#2d3c58"], ["charcoal", "Charcoal", "mid", "#2f3638"],
  ["oak", "Oak veneer", "premium", "#c49a68", { wood: true }], ["walnut", "Walnut veneer", "premium", "#6a4631", { wood: true }],
  ["blackoak", "Black oak", "premium", "#2d2926", { wood: true }],
]);

export const HANDLES = table(null, [
  ["knob", "Steel knobs", "budget", "#b9bcbd"], ["black", "Black bar handles", "mid", "#222526"],
  ["brass", "Brass bar handles", "premium", "#b8924e"], ["none", "Handleless", "premium", "#33383a"],
]);

export const COUNTERS = table("kitchen.countertop", [
  ["lam-white", "White laminate", "budget", "#e9e7e1"], ["lam-oak", "Oak-look laminate", "budget", "#c29b6b", { wood: true }],
  ["oak", "Solid oak", "mid", "#b58a55", { wood: true }], ["quartz-white", "White quartz", "mid", "#ece9e2", { stone: true }],
  ["quartz-grey", "Grey quartz", "mid", "#9b9c98", { stone: true }], ["granite", "Black granite", "premium", "#2c2d2e", { stone: true }],
  ["marble", "Marble", "premium", "#e6e2da", { stone: true, veins: true }], ["ceramic", "Ceramic concrete", "premium", "#8f8c86", { stone: true }],
]);

export const SPLASHBACKS = table("kitchen.backsplash", [
  ["metro", "White metro tile", "budget", "#f1f0ec", { n: 6, metres: 0.6, grout: "#b9b8b2" }],
  ["square", "White square tile", "budget", "#f3f2ee", { n: 4, metres: 0.6, grout: "#c9c8c2" }],
  ["zellige", "Sage zellige", "mid", "#93ab94", { n: 6, metres: 0.6, grout: "#d8d8cf", jitter: 18 }],
  ["large", "Large grey tile", "mid", "#b9bab5", { n: 2, metres: 1.2, grout: "#9c9d98" }],
  ["marble", "Marble slab", "premium", "#e4e0d8", { slab: true }],
  ["glass", "Black glass", "premium", "#1f2224", { glass: true }],
]);

export const WET_WALLS = table("bathroom.wall_tiling", [
  ["square", "White 20×20 tile", "budget", "#f1f1ec", { n: 6, metres: 1.2, grout: "#c3c4be" }],
  ["metro", "White metro tile", "budget", "#eeeee9", { n: 8, metres: 1.2, grout: "#a9aaa4" }],
  ["greylarge", "Large light grey", "mid", "#d5d7d2", { n: 2, metres: 1.2, grout: "#a6aaa5", mottled: true }],
  ["sandstone", "Sand stone", "mid", "#d6c7ac", { n: 2, metres: 1.2, grout: "#b3a488", mottled: true }],
  ["zellige", "Green zellige", "premium", "#6f9180", { n: 8, metres: 0.9, grout: "#d6d8d0", jitter: 22 }],
  ["marble", "Marble slab", "premium", "#e8e5de", { slab: true }],
  ["terrazzo", "Terrazzo", "premium", "#ddd8cd", { terrazzo: true }],
]);

export const WET_FLOORS = table("bathroom.floor_tiling", [
  ["mosaic", "Small grey tile", "budget", "#a6a8a5", { n: 9, metres: 0.9, grout: "#7f817e" }],
  ["greylarge", "Large grey tile", "mid", "#8f9391", { n: 2, metres: 1.2, grout: "#6d716f", mottled: true }],
  ["slate", "Dark slate tile", "mid", "#54595b", { n: 3, metres: 1.2, grout: "#3d4143", mottled: true }],
  ["terrazzo", "Terrazzo", "premium", "#cfc9bd", { terrazzo: true }],
  ["blackmosaic", "Black mosaic", "premium", "#2f3132", { n: 12, metres: 0.9, grout: "#8d8f8c" }],
]);

export const VANITIES = table(null, [
  ["white", "White", "budget", "#f3f2ed"], ["oak", "Oak", "mid", "#c49a68", { wood: true }],
  ["walnut", "Walnut", "premium", "#6a4631", { wood: true }], ["black", "Matt black", "premium", "#26292a"],
]);

export const FITTINGS = table("bathroom.fixtures", [
  ["chrome", "Chrome", "budget", "#c9ced1"], ["black", "Matt black", "mid", "#222526"], ["brass", "Brushed brass", "premium", "#b8924e"],
]);

export const DOORS = table("doors.interior", [
  ["flat", "Flat white", "budget", "#f3f2ee"], ["panel", "White panelled", "mid", "#f4f3ef"],
  ["oak", "Oak veneer", "premium", "#b78a58", { wood: true }], ["black", "Black", "premium", "#2b2e30"],
  ["glazed", "Glazed white", "premium", "#f4f3ef", { glazed: true }],
]);

export const SAUNA_WOODS = table("sauna.panelling", [
  ["pine", "Pine", "budget", "#d9b57f"], ["aspen", "Aspen", "mid", "#e6d2ac"], ["thermo", "Heat-treated wood", "premium", "#6d4329"],
]);

export const DECKS = table("balcony.floor", [
  ["click", "Click deck tiles", "budget", "#a98058"], ["pine", "Wood decking", "mid", "#bd9466"], ["composite", "Composite decking", "premium", "#6f6a63"],
]);

// Furniture colours are for presentation only and cost nothing.
export const FABRICS = table(null, [
  ["sage", "Sage", "mid", "#a9b2ac"], ["oat", "Oat", "mid", "#cfc4ae"], ["blue", "Denim blue", "mid", "#5d7285"],
  ["charcoal", "Charcoal", "mid", "#4a4f53"], ["rust", "Rust", "mid", "#9c5740"], ["green", "Bottle green", "mid", "#47604c"], ["mustard", "Mustard", "mid", "#c49a45"],
]);
export const WOODS = table(null, [
  ["light", "Light oak", "mid", "#c49a68"], ["birch", "Birch", "mid", "#dcc39a"], ["walnut", "Walnut", "mid", "#6d4c34"], ["black", "Black stain", "mid", "#33302d"],
]);

/* ------------------------------------------------------------ appliances */

const opt = (id, name, price, extra = {}) => ({ id, name, price, ...extra });
const KEEP = opt("keep", "Keep what's there", null);

export const APPLIANCES = {
  fridge: { name: "Fridge-freezer", fi: "Jääkaappipakastin", room: "kitchen", options: [KEEP, opt("white", "White, freestanding", [450, 700]), opt("steel", "Steel, freestanding", [800, 1200]), opt("integrated", "Integrated, behind a cabinet front", [1100, 1700]), opt("american", "Side-by-side", [1600, 2800])] },
  oven: { name: "Oven", fi: "Uuni", room: "kitchen", options: [KEEP, opt("cooker", "Freestanding cooker with hob", [450, 700]), opt("builtin", "Built-in oven", [350, 600]), opt("tall", "Eye-level pyrolytic oven", [700, 1200])] },
  hob: { name: "Hob", fi: "Liesitaso", room: "kitchen", options: [KEEP, opt("ceramic", "Ceramic", [250, 450]), opt("induction", "Induction", [450, 900]), opt("extractor", "Induction with built-in extractor", [1500, 2800])] },
  hood: { name: "Cooker hood", fi: "Liesikupu", room: "kitchen", options: [KEEP, opt("basic", "Basic white", [100, 200]), opt("chimney", "Steel chimney", [250, 500]), opt("angled", "Black glass, angled", [350, 700])] },
  dishwasher: { name: "Dishwasher", fi: "Astianpesukone", room: "kitchen", options: [KEEP, opt("slim", "Slim 45 cm", [350, 500]), opt("full", "Integrated 60 cm", [500, 800]), opt("quiet", "Quiet premium 60 cm", [900, 1400])] },
  microwave: { name: "Microwave", fi: "Mikroaaltouuni", room: "kitchen", options: [KEEP, opt("counter", "Countertop", [100, 200]), opt("builtin", "Built-in", [350, 600])] },
  washer: { name: "Washing machine", fi: "Pyykinpesukone", room: "laundry", options: [KEEP, opt("w7", "7 kg front loader", [400, 600]), opt("w9", "9 kg front loader", [650, 900]), opt("combo", "Washer-dryer", [800, 1200])] },
  dryer: { name: "Tumble dryer", fi: "Kuivausrumpu", room: "laundry", options: [KEEP, opt("heatpump", "Heat-pump dryer", [600, 900])] },
};

/** Kitchen appliances stand in a kitchen; the laundry machines in the one room the plan gives them to. */
export const standsIn = (appliance, room) => (appliance.room === "laundry" ? !!room.laundry : appliance.room === room.type);

export const applianceCode = (slot, id) => `appliance.${slot}.${id}`;

/** What a new kitchen comes with at each level, unless you pick something else. */
const APPLIANCE_PRESET = {
  budget: { fridge: "white", oven: "cooker", hob: "keep", hood: "basic", dishwasher: "slim", microwave: "keep" },
  mid: { fridge: "steel", oven: "builtin", hob: "induction", hood: "chimney", dishwasher: "full", microwave: "keep" },
  premium: { fridge: "integrated", oven: "tall", hob: "induction", hood: "angled", dishwasher: "quiet", microwave: "builtin" },
};

/** The appliance in a slot: your pick, else what the new kitchen includes, else what is already there. */
export function applianceFor(project, slot, kitchenTier) {
  return project.appliances?.[slot] ?? (kitchenTier ? APPLIANCE_PRESET[kitchenTier][slot] || "keep" : "keep");
}

/* ------------------------------------------------------------ choices */

export const PARTS = {
  floor: { label: "Floor", table: FLOORS, packages: ["floor"] },
  wall: { label: "Wall colour", table: PAINTS, packages: ["paint"], custom: true },
  accent: { label: "Feature wall", table: PAINTS, packages: ["paint"], custom: true, optional: true },
  door: { label: "Door", table: DOORS, packages: ["door"] },
  fronts: { label: "Cabinet fronts", table: CABINETS, packages: ["kitchen", "refresh", "utility"] },
  handles: { label: "Handles", table: HANDLES, packages: ["kitchen", "refresh"] },
  counter: { label: "Worktop", table: COUNTERS, packages: ["kitchen", "refresh", "utility"] },
  splash: { label: "Splashback", table: SPLASHBACKS, packages: ["kitchen"] },
  wetWall: { label: "Wall tiles", table: WET_WALLS, packages: ["bathroom", "wc", "utility"] },
  wetFloor: { label: "Floor tiles", table: WET_FLOORS, packages: ["bathroom", "wc", "utility"] },
  vanity: { label: "Basin cabinet", table: VANITIES, packages: ["bathroom", "wc", "fixtures"] },
  fittings: { label: "Taps and fittings", table: FITTINGS, packages: ["bathroom", "wc", "fixtures"] },
  saunaWood: { label: "Sauna wood", table: SAUNA_WOODS, packages: ["sauna"] },
  deck: { label: "Balcony floor", table: DECKS, packages: ["balcony"] },
  fabric: { label: "Furniture fabric", table: FABRICS, packages: [] },
  wood: { label: "Furniture wood", table: WOODS, packages: [] },
};

export const ROOM_PARTS = {
  living: ["floor", "wall", "accent", "fabric", "wood"],
  bedroom: ["floor", "wall", "accent", "door", "fabric", "wood"],
  hall: ["floor", "wall", "wood"],
  kitchen: ["fronts", "handles", "counter", "splash", "floor", "wall"],
  bathroom: ["wetWall", "wetFloor", "vanity", "fittings", "door"],
  wc: ["wetWall", "wetFloor", "vanity", "fittings", "door"],
  utility: ["fronts", "counter", "wetWall", "wetFloor", "door"],
  dining: ["floor", "wall", "accent", "fabric", "wood"],
  study: ["floor", "wall", "accent", "door", "fabric", "wood"],
  closet: ["floor", "wall", "door", "wood"],
  storage: ["floor", "wall", "door", "wood"],
  sauna: ["saunaWood"],
  balcony: ["deck"],
};

// What each interior style starts from at budget, mid and premium.
const byTier = (budget, mid, premium) => ({ budget, mid, premium });
const STYLE_PRESETS = {
  nordic: {
    floor: byTier("laminate-grey", "vinyl-oak", "herring-oak"), wall: byTier("chalk", "warm", "warm"), accent: byTier("none", "sage", "sage"),
    fronts: byTier("white", "warmwhite", "oak"), counter: byTier("lam-oak", "quartz-white", "marble"), splash: byTier("metro", "large", "marble"),
    wetWall: byTier("square", "greylarge", "marble"), wetFloor: byTier("mosaic", "greylarge", "terrazzo"), vanity: byTier("white", "oak", "oak"),
    fabric: "sage", wood: "light", saunaWood: byTier("pine", "aspen", "thermo"),
  },
  modern: {
    floor: byTier("laminate-grey", "vinyl-smoked", "walnut-wide"), wall: byTier("chalk", "chalk", "greige"), accent: byTier("none", "slate", "charcoal"),
    fronts: byTier("grey", "charcoal", "blackoak"), counter: byTier("lam-white", "quartz-white", "ceramic"), splash: byTier("square", "large", "glass"),
    wetWall: byTier("square", "greylarge", "terrazzo"), wetFloor: byTier("mosaic", "slate", "blackmosaic"), vanity: byTier("white", "black", "walnut"),
    fabric: "charcoal", wood: "walnut", saunaWood: byTier("pine", "thermo", "thermo"),
  },
  classic: {
    floor: byTier("laminate-light", "parquet-oak", "herring-smoked"), wall: byTier("warm", "warm", "sand"), accent: byTier("none", "forest", "teal"),
    fronts: byTier("warmwhite", "cream", "sage"), counter: byTier("lam-oak", "oak", "granite"), splash: byTier("square", "zellige", "marble"),
    wetWall: byTier("metro", "sandstone", "zellige"), wetFloor: byTier("mosaic", "greylarge", "terrazzo"), vanity: byTier("white", "oak", "walnut"),
    fabric: "rust", wood: "light", saunaWood: byTier("pine", "aspen", "thermo"),
  },
};

const SHARED = {
  door: byTier("flat", "panel", "oak"), handles: byTier("knob", "black", "none"), fittings: byTier("chrome", "black", "brass"), deck: byTier("click", "pine", "composite"),
};

/** The chosen material for a part: your pick, else what the style gives at that level. */
export function finishId(project, roomId, part, tier = "mid") {
  const picked = project.finishes?.[roomId]?.[part];
  if (picked !== undefined) return picked;
  const preset = (STYLE_PRESETS[project.style] || STYLE_PRESETS.nordic)[part] ?? SHARED[part];
  return typeof preset === "string" ? preset : preset[tier];
}

/** The material's details; a custom "#rrggbb" wall colour works as a material too. */
export function finish(project, roomId, part, tier) {
  const id = finishId(project, roomId, part, tier);
  if (id === "none") return null;
  if (id.startsWith("#")) return { id, name: "Your colour", color: id, tier: "mid" };
  return PARTS[part].table[id] || null;
}
