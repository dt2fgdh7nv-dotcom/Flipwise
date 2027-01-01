// What the assistant is told, and what it may change. FlipWise calculates; Claude advises.
import { PACKAGES, RATES, STATUSES, maintenanceName, maxOffer, packagesFor, payoff, setPackage } from "./engine.js";
import { STYLES } from "./styles.js";
import { areaOf } from "./layout.js";
import { APPLIANCES, PARTS, ROOM_PARTS, applianceFor, finish } from "./materials.js";
import { NOW_YEAR, getState, setState, updateDeal, updateProject, model, currentProject } from "./store.js";

const R = (n) => Math.round(n);

/** Numbers and facts for the current project. No street address, names or emails are sent. */
export function context() {
  const project = currentProject();
  const { plan, a } = model(project);
  const e = a.expected;
  return {
    today: new Date().toISOString().slice(0, 10),
    property: {
      district: project.district, city: project.city, postalCode: project.postal, type: project.type, ownership: project.ownership,
      areaM2: project.area, layout: project.layout, buildYear: project.buildYear, condition: project.condition, stage: STATUSES[project.status],
    },
    dealEUR: {
      purchasePrice: project.deal.price, companyLoanShare: project.deal.debtShare, monthsHeld: project.deal.months, interestPct: project.deal.rate,
      salePrice: R(a.val.sale), valueAsIs: a.val.asIs, renovationInclVat: R(e.renovation), totalCost: R(e.totalCost), profitAfterTax: R(e.profit),
      returnPct: +(e.roi * 100).toFixed(1), breakEvenSalePrice: R(e.breakEven), worstProfit: R(a.scenarios.worst.profit), bestProfit: R(a.scenarios.best.profit),
      maxOfferForTargetReturn: maxOffer(project, a.base, getState().targetRoi), targetReturnPct: R(getState().targetRoi * 100), taxProfile: project.deal.taxProfile,
    },
    taxRatesPct: Object.fromEntries(Object.entries(RATES).map(([k, r]) => [k, r.value])),
    rooms: plan.rooms.map((r) => ({ id: r.id, name: r.name, m2: +areaOf(r).toFixed(1), packages: packagesFor(r), selected: project.scope[r.id] || {}, pickedMaterials: project.finishes?.[r.id] })),
    appliances: Object.fromEntries(Object.keys(APPLIANCES).map((slot) => [slot, applianceFor(project, slot, plan.rooms.map((r) => project.scope[r.id]?.kitchen).find(Boolean) || null)])),
    renovationOptionsInclVat: payoff(project, plan, getState().prices, NOW_YEAR).map((r) => ({ room: r.roomId, package: r.pkg, selected: r.active, tier: r.tier, cost: R(r.cost), valueAdded: R(r.value), net: R(r.net) })),
    plannedHousingCompanyWorks: (project.pts || []).map((m) => `${maintenanceName(m.kind)} ${m.year}, about ${R(m.perM2 * project.area)} EUR share`),
    riskFlags: a.risks.map((r) => `${r.severity}: ${r.title}`),
  };
}

export const INSTRUCTIONS = `You are the assistant inside FlipWise, a tool for flipping apartments and rowhouses in Finland.
Answer in plain English, short and concrete (under 120 words unless asked for more). No markdown, no headings, no tables.
Use the numbers in the project data; they are calculated by the app. Do not invent prices or sales. Value added per renovation is a modelling assumption, so say it is an estimate when it matters.
When the user asks to change something, use the tools, then report the new profit. Never present anything as a guarantee; for tax or legal points suggest checking with a tax advisor, the isännöitsijä or a licensed professional.`;

function figures() {
  const project = currentProject();
  const { a } = model(project);
  return {
    renovationInclVat: R(a.expected.renovation), salePrice: R(a.val.sale), profitAfterTax: R(a.expected.profit), returnPct: +(a.expected.roi * 100).toFixed(1),
    maxOfferForTargetReturn: maxOffer(project, a.base, getState().targetRoi),
  };
}

const FIELDS = { purchasePrice: "price", salePrice: "saleOverride", monthsHeld: "months", interestPct: "rate", loanSharePct: "ltv" };

/** Page functions Claude may call. Each returns the new headline figures. */
export function tools(onAction) {
  return [
    {
      name: "set_renovation",
      description: "Switch a renovation package on or off in one room, or in every room that has it (room='all'). Returns the new figures.",
      inputSchema: { type: "object", properties: { room: { type: "string", description: "room id or 'all'" }, package: { type: "string", enum: Object.keys(PACKAGES) }, tier: { type: "string", enum: ["off", "budget", "mid", "premium"] } }, required: ["room", "package", "tier"] },
      execute({ room, package: pkg, tier }) {
        const project = currentProject();
        const { plan } = model(project);
        const rooms = plan.rooms.filter((r) => (room === "all" || r.id === room) && packagesFor(r).includes(pkg));
        if (!rooms.length) throw new Error(`No room '${room}' takes package '${pkg}'`);
        if (!["off", "budget", "mid", "premium"].includes(tier)) throw new Error("Unknown tier");
        updateProject(project.id, (p) => ({ scope: rooms.reduce((scope, r) => setPackage(scope, r.id, pkg, tier), p.scope) }));
        setState({ room: rooms.length === 1 ? rooms[0].id : null });
        onAction(`${PACKAGES[pkg].name}: ${tier === "off" ? "removed" : tier} in ${rooms.map((r) => r.name).join(", ")}`);
        return figures();
      },
    },
    {
      name: "set_material",
      description: `Pick the colour or material of one part in one room, or in every room that has that part (room='all'). Parts and their material ids: ${Object.entries(PARTS).map(([part, p]) => `${part}: ${Object.keys(p.table).join("|")}`).join("; ")}. wall and accent also take a hex colour like #aabbcc; accent takes 'none'. Returns the new figures.`,
      inputSchema: { type: "object", properties: { room: { type: "string", description: "room id or 'all'" }, part: { type: "string", enum: Object.keys(PARTS) }, material: { type: "string" } }, required: ["room", "part", "material"] },
      execute({ room, part, material }) {
        const project = currentProject();
        const { plan } = model(project);
        const def = PARTS[part];
        if (!def) throw new Error("Unknown part");
        const ok = def.table[material] || (def.custom && /^#[0-9a-f]{6}$/i.test(material)) || (def.optional && material === "none");
        if (!ok) throw new Error(`Unknown material '${material}' for ${part}`);
        const rooms = plan.rooms.filter((r) => (room === "all" || r.id === room) && ROOM_PARTS[r.type].includes(part));
        if (!rooms.length) throw new Error(`No room '${room}' has '${part}'`);
        updateProject(project.id, (p) => {
          const finishes = { ...p.finishes };
          let scope = p.scope;
          for (const r of rooms) {
            finishes[r.id] = { ...finishes[r.id], [part]: material };
            const wanted = def.packages.filter((pkg) => packagesFor(r).includes(pkg));
            if (wanted.length && !wanted.some((pkg) => scope[r.id]?.[pkg])) scope = setPackage(scope, r.id, wanted[0], def.table[material]?.tier || "mid");
          }
          return { finishes, scope };
        });
        const after = currentProject();
        onAction(`${def.label}: ${finish(after, rooms[0].id, part)?.name || "none"} in ${rooms.map((r) => r.name).join(", ")}`);
        return figures();
      },
    },
    {
      name: "set_appliance",
      description: `Choose a kitchen or bathroom appliance. Options: ${Object.entries(APPLIANCES).map(([slot, a]) => `${slot}: ${a.options.map((o) => o.id).join("|")}`).join("; ")}. Returns the new figures.`,
      inputSchema: { type: "object", properties: { appliance: { type: "string", enum: Object.keys(APPLIANCES) }, option: { type: "string" } }, required: ["appliance", "option"] },
      execute({ appliance, option }) {
        const def = APPLIANCES[appliance];
        if (!def?.options.some((o) => o.id === option)) throw new Error("Unknown appliance or option");
        const project = currentProject();
        updateProject(project.id, { appliances: { ...project.appliances, [appliance]: option } });
        onAction(`${def.name}: ${def.options.find((o) => o.id === option).name}`);
        return figures();
      },
    },
    {
      name: "set_assumption",
      description: "Change a deal assumption: purchasePrice, salePrice (EUR), monthsHeld, interestPct or loanSharePct. Returns the new figures.",
      inputSchema: { type: "object", properties: { field: { type: "string", enum: Object.keys(FIELDS) }, value: { type: "number" } }, required: ["field", "value"] },
      execute({ field, value }) {
        const n = Number(value);
        if (!FIELDS[field] || !Number.isFinite(n) || n < 0) throw new Error("Invalid field or value");
        updateDeal(currentProject().id, { [FIELDS[field]]: n });
        onAction(`${field} set to ${n.toLocaleString("en-US")}`);
        return figures();
      },
    },
    {
      name: "show_in_3d",
      description: "Move the 3D camera: choose a room, a camera (3d, plan or walk) and whether to show today, after or a comparison. Also can change the interior style.",
      inputSchema: { type: "object", properties: { room: { type: "string" }, camera: { type: "string", enum: ["3d", "plan", "walk"] }, show: { type: "string", enum: ["today", "after", "compare"] }, style: { type: "string", enum: Object.keys(STYLES) } } },
      execute({ room, camera, show, style }) {
        const project = currentProject();
        const { plan } = model(project);
        const patch = {};
        if (room && plan.rooms.some((r) => r.id === room)) patch.room = room;
        if (camera) patch.view = camera === "3d" ? "dollhouse" : camera;
        if (show) patch.mode = show === "today" ? "before" : show;
        setState(patch);
        if (style && STYLES[style]) updateProject(project.id, { style });
        location.hash = "studio";
        onAction("Updated the 3D view");
        return { shown: true };
      },
    },
  ];
}

export const suggestPrompt = () => `${INSTRUCTIONS}
Project data: ${JSON.stringify(context())}

Decide which renovations are worth doing to maximise profit here. Consider planned housing company works, building age and the area's price level.
Reply with only JSON: {"headline": "one sentence verdict on the deal", "picks": [{"room": "room id", "package": "package id", "verdict": "do" or "skip", "tier": "budget"|"mid"|"premium", "why": "one short sentence", "confidence": "low"|"medium"|"high"}], "assumptions": ["short sentence"]}
Give at most 7 picks, the most important first, using only room and package ids from renovationOptionsInclVat.`;

export const photoPrompt = (room) => `This is a photo taken in a Finnish home that may be renovated and resold.${room ? ` The user says it shows the ${room}.` : ""}
Available renovation packages: ${Object.entries(PACKAGES).map(([id, p]) => `${id} (${p.name}; ${p.rooms.join("/")})`).join(", ")}.
Reply with only JSON: {"roomType": "living"|"bedroom"|"kitchen"|"dining"|"study"|"bathroom"|"wc"|"utility"|"sauna"|"hall"|"closet"|"storage"|"balcony"|"other", "summary": "one or two sentences", "issues": ["visible condition problems"], "dated": ["dated elements"], "picks": [{"package": "package id", "why": "one short sentence"}], "confidence": "low"|"medium"|"high"}
Only report what is visible. If the photo is not of a room, set roomType to "other" and leave picks empty.`;

export const marketPrompt = () => {
  const p = currentProject();
  return `Search the web for the current price level of ${p.type === "rowhouse" ? "rowhouses" : "apartments"} in ${[p.district, p.city, p.postal].filter(Boolean).join(", ")}, Finland: typical debt-free price per square metre for older homes, and how renovated homes compare with unrenovated ones. The home is ${p.area} m², ${p.layout}, built ${p.buildYear}.
Answer in plain text under 150 words, with the year of each figure. Say clearly if you could not find figures for this exact area. No markdown.`;
};
