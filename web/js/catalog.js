// Unit prices, euros excluding VAT (labour + materials), Finland 2026.
// PROVISIONAL FlipWise estimates: replace with quotes or your own price list (editable in the app).
import { APPLIANCES, applianceCode } from "./materials.js";

export const PRICE_SOURCE = "FlipWise provisional estimate";
export const PRICE_DATE = "2026-10-17";

const item = (name, fi, unit, budget, mid, premium, labor, extra = {}) => ({ name, fi, unit, budget, mid, premium, labor, ...extra });

export const ITEMS = {
  "kitchen.demolition": item("Remove old kitchen", "Keittiön purku", "room", [400, 700], [500, 900], [600, 1000], 0.9),
  "kitchen.cabinets": item("Cabinets & doors, installed", "Keittiökalusteet", "lm", [450, 800], [900, 1500], [1800, 3500], 0.25),
  "kitchen.refresh": item("Door & handle swap", "Ovien ja vetimien vaihto", "lm", [120, 220], [220, 400], [400, 700], 0.3),
  "kitchen.countertop": item("Worktop", "Työtaso", "lm", [80, 180], [250, 500], [600, 1200], 0.25),
  "kitchen.sink": item("Sink, tap & water connections", "Allas ja vesiliitännät", "pcs", [400, 700], [700, 1100], [1200, 2000], 0.55, { cert: "plumbing", notice: true }),
  "kitchen.backsplash": item("Backsplash tiling", "Välitilan laatoitus", "m2", [80, 120], [110, 170], [160, 260], 0.6),

  "bathroom.demolition": item("Strip-out to structures", "Märkätilan purku", "m2", [200, 300], [220, 330], [250, 380], 0.95, { notice: true }),
  "bathroom.waterproofing": item("Waterproofing", "Vedeneristys", "m2", [45, 65], [50, 75], [60, 90], 0.7, { cert: "waterproofing", notice: true }),
  "bathroom.floor_tiling": item("Floor tiling & falls", "Lattialaatoitus ja kaadot", "m2", [120, 170], [150, 220], [200, 320], 0.65),
  "bathroom.wall_tiling": item("Wall tiling", "Seinälaatoitus", "m2", [75, 110], [95, 150], [140, 240], 0.65),
  "bathroom.fixtures": item("WC, basin unit, shower & mirror", "WC, allas, suihku, peili", "set", [900, 1500], [1600, 2800], [3000, 6000], 0.3, { cert: "plumbing" }),
  "bathroom.plumbing": item("Floor drain & water pipes", "Lattiakaivo ja vesijohdot", "room", [900, 1500], [1100, 1800], [1400, 2400], 0.7, { cert: "plumbing", notice: true }),
  "bathroom.electrical": item("Wet-room electrics", "Märkätilan sähkötyöt", "room", [600, 1000], [800, 1300], [1200, 2200], 0.7, { cert: "electrical", notice: true }),
  "bathroom.ventilation": item("Exhaust valve or fan", "Poistoilma", "pcs", [150, 300], [250, 450], [400, 800], 0.6, { notice: true }),
  "bathroom.floor_heating": item("Electric floor heating", "Lattialämmitys", "m2", [70, 110], [80, 130], [100, 160], 0.6, { cert: "electrical" }),
  "bathroom.ceiling": item("Moisture-proof ceiling", "Märkätilan katto", "m2", [40, 70], [60, 100], [90, 150], 0.7),

  "wc.fixtures": item("WC seat, hand basin & mirror", "WC-istuin, käsienpesuallas, peili", "set", [550, 900], [900, 1500], [1600, 3000], 0.35, { cert: "plumbing" }),
  "wc.plumbing": item("Floor drain & water pipes, small WC", "Lattiakaivo ja vesijohdot, erillis-WC", "room", [500, 900], [700, 1200], [900, 1500], 0.7, { cert: "plumbing", notice: true }),
  "utility.cabinets": item("Utility cabinets, worktop & sink", "Kodinhoitohuoneen kalusteet ja allas", "lm", [250, 450], [450, 750], [800, 1400], 0.3),
  "utility.plumbing": item("Floor drain, sink & machine connections", "Lattiakaivo ja koneliitännät", "room", [800, 1300], [1000, 1600], [1300, 2200], 0.7, { cert: "plumbing", notice: true }),
  "wet.new_drain": item("New water & drain run for an added wet room", "Uudet vesi- ja viemärilinjat", "room", [1500, 3000], [1800, 3600], [2000, 4200], 0.75, { cert: "plumbing", notice: true }),
  "storage.fitted": item("Fitted rails, drawers & shelves", "Vaatehuoneen kalusteet", "lm", [150, 280], [300, 520], [600, 1100], 0.3),

  "flooring.removal": item("Remove old floor", "Vanhan lattian purku", "m2", [8, 15], [10, 18], [12, 20], 0.95),
  "flooring.laminate": item("Laminate, installed", "Laminaatti", "m2", [28, 40], [38, 55], [55, 75], 0.45),
  "flooring.vinyl": item("Vinyl plank, installed", "Vinyylilankku", "m2", [35, 50], [45, 65], [60, 90], 0.45),
  "flooring.parquet": item("Parquet, installed", "Parketti", "m2", [55, 75], [75, 110], [110, 180], 0.35),

  "flooring.tile": item("Floor tiles, installed", "Lattialaatta", "m2", [55, 80], [75, 115], [110, 170], 0.55),
  "flooring.microcement": item("Microcement floor", "Mikrosementti", "m2", [90, 130], [110, 160], [140, 210], 0.65),

  "walls.demolish": item("Remove partition wall", "Väliseinän purku", "m2", [25, 45], [30, 55], [35, 65], 0.9, { notice: true }),
  "walls.build": item("New partition wall, boarded", "Uusi väliseinä", "m2", [60, 90], [75, 110], [90, 140], 0.6, { notice: true }),
  "walls.survey": item("Structural check before removing walls", "Rakenteiden selvitys", "job", [300, 600], [400, 800], [500, 1000], 1),

  "walls.paint": item("Paint walls incl. patching", "Seinien maalaus", "m2", [10, 14], [13, 18], [17, 25], 0.8),
  "walls.ceiling": item("Paint ceiling", "Katon maalaus", "m2", [11, 15], [14, 19], [18, 26], 0.8),

  "doors.interior": item("Interior door with frame", "Väliovi karmeineen", "pcs", [280, 420], [400, 650], [650, 1200], 0.35),

  "electrical.light": item("Light fixture, installed", "Valaisin", "pcs", [80, 150], [150, 300], [300, 700], 0.35, { cert: "electrical" }),
  "electrical.socket": item("Add or move socket", "Pistorasia", "pcs", [90, 140], [110, 170], [140, 220], 0.7, { cert: "electrical" }),

  "sauna.heater": item("Sauna heater", "Kiuas", "pcs", [700, 1100], [1000, 1700], [1800, 3500], 0.25, { cert: "electrical" }),
  "sauna.panelling": item("Wall & ceiling panelling", "Paneelointi", "m2", [60, 90], [80, 120], [120, 200], 0.55),
  "sauna.benches": item("Sauna benches", "Lauteet", "set", [600, 1000], [900, 1600], [1600, 3000], 0.45),
  "sauna.door": item("Glass sauna door", "Saunan lasiovi", "pcs", [350, 500], [450, 700], [700, 1200], 0.25),

  "balcony.floor": item("Balcony floor", "Parvekkeen lattia", "m2", [40, 70], [60, 100], [90, 160], 0.5, { notice: true }),

  "general.waste": item("Protection, waste & skip", "Suojaukset ja jätehuolto", "job", [400, 800], [600, 1100], [900, 1600], 0.6),
  "general.cleaning": item("Final cleaning", "Loppusiivous", "m2", [4, 6], [5, 8], [7, 10], 0.95),
  "general.asbestos": item("Asbestos survey", "Asbestikartoitus", "job", [500, 900], [600, 1000], [700, 1200], 1, { cert: "asbestos" }),
};

// Appliances cost the same whatever the renovation level: you pay for the model you pick.
for (const [slot, appliance] of Object.entries(APPLIANCES))
  for (const option of appliance.options)
    if (option.price) ITEMS[applianceCode(slot, option.id)] = item(`${appliance.name}: ${option.name.toLowerCase()}`, appliance.fi, "pcs", option.price, option.price, option.price, 0.1, { flat: true });

export const CERTS = {
  waterproofing: { label: "Certified waterproofer", detail: "Wet-room waterproofing needs a certified installer and a tested system, documented for the housing company." },
  electrical: { label: "Registered electrical contractor", detail: "Electrical work needs a Tukes-registered contractor and a commissioning inspection report." },
  plumbing: { label: "Qualified plumber (LVI)", detail: "Water and drain work affects the whole building. Housing companies usually require a qualified installer." },
  asbestos: { label: "Asbestos surveyor", detail: "Buildings from before 1994 need a survey before demolition. Removal needs a licensed contractor." },
};

export const TIERS = ["budget", "mid", "premium"];
export const TIER_LABEL = { budget: "Budget", mid: "Mid", premium: "Premium" };
