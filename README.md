# FlipWise (demo)

A demo of a tool for flipping apartments and rowhouses in Finland: a 3D model of the home with before/after,
renovation cost and value, a money model, a client report and an AI assistant. All properties are fictional.

> Estimates only — verify with a tax advisor, isännöitsijä, and licensed professionals.

## What is in it

| Screen | What you can do |
|---|---|
| 3D studio | Spin the home, view the floor plan, walk inside, wipe between today and after, switch style, toggle renovations per room |
| Money | Sliders for the deal, three scenarios, where the money goes, price sensitivity, which renovations pay off, maximum offer |
| Client report | Before/after pictures, plan, scenarios, risks, PDF download |
| Portfolio | All projects; add a property from listing basics and get a 3D floor plan for it |
| Prices | The unit price list; type your own quotes over the estimates |
| Ask AI | Chat that can change the model, renovation advice, room photo check, web price search |

## Three ways to open it

| Way | What you get |
|---|---|
| The claude.ai link | Everything, including the AI assistant (it runs on the viewer's Claude account, so no API key) |
| **Install as app** (button in the top bar, shown in the Claude desktop app) | The same page in its own window |
| `dist/FlipWise.html` | One file that opens by double-click and works offline. No AI; everything else works |

Changes are saved separately in each of these; they do not sync.

## Development

Plain HTML, CSS and ES modules in `web/`. The web version needs no build step.

```bash
npm install
npm test             # engine and floor-plan tests
npm run build:html   # makes dist/FlipWise.html
npm run test:ui      # builds, then drives the whole app in Chromium with a stand-in for Claude
npm run serve        # http://localhost:4173 (needs internet for three.js and preact from the CDN)
```

## Code

```
web/js/engine.js    costs, value added, Finnish deal maths, risk flags (pure)
web/js/layout.js    floor plan from size and layout such as "3h+k+s" (pure)
web/js/catalog.js   unit prices
web/js/data.js      demo projects
web/js/scene.js     3D walls, doors, camera and light
web/js/furniture.js fixtures and furniture per room
web/js/shapes.js    materials and geometry
web/js/textures.js  wood, tile, fabric and other surfaces, drawn in code
scripts/build-html.mjs  packs everything into one HTML file
web/js/ai.js        what the assistant is told and may change
web/js/views/       screens
```

## What is a demo shortcut

This is for showing the idea, not yet a product to sell:

- No accounts or shared database. Changes are saved in the viewer's browser only.
- Floor plans are generated from size and layout, not measured from real drawings.
- Renovation prices are provisional estimates. "Value added" per renovation is an assumption in `engine.js`.
- Comparable sales are fictional. A real product needs a licensed data source.
- No photo-realistic AI "after" images; the 3D model stands in for them.

The earlier server-based version (accounts, workspaces, PostgreSQL) is on the branch
`claude/phase-2-cost-estimator` and can be the base for the sellable product.
