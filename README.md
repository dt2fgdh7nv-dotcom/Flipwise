# FlipWise (demo)

A demo of a tool for flipping apartments and rowhouses in Finland: a 3D model of the home with before/after,
renovation cost and value, a money model, a client report and an AI assistant. All properties are fictional.

> Estimates only — verify with a tax advisor, isännöitsijä, and licensed professionals.

## What is in it

| Screen | What you can do |
|---|---|
| 3D studio | Spin the home, view the floor plan, walk inside, wipe between today and after, switch style, toggle renovations per room |
| Edit layout | Drag rooms, walls, corners, doors and windows; add or delete rooms; move, turn, add and remove furniture. Moving walls is costed and flagged |
| Materials | Per room: floor, paint, cabinet fronts, handles, worktop, tiles, fittings, fabrics and wood, plus kitchen and laundry appliances |
| Finish level | Budget, mid and premium side by side, each with its own cost, materials and furniture models in 3D |
| Photo | Ray-traced picture of the current view with real bounced light; save it as a JPEG |
| Money | Official sale prices for the postal code from Statistics Finland, sliders for the deal, three scenarios, where the money goes, price sensitivity, which renovations pay off, maximum offer |
| Client report | Before/after pictures, plan, scenarios, risks, PDF download |
| Portfolio | All projects; add a property from listing basics and get a 3D floor plan for it |
| Prices | The unit price list; type your own quotes over the estimates, or check today's prices on the web and accept the ones with a source |
| Ask AI | Chat that can change the model, renovation advice, room photo check, web price search |

"Check today's prices" and "Check today's market" search the web through the viewer's own Claude account, so they
only work on the claude.ai link. Nothing changes until the user accepts the figures. They are close to live, not a live feed.

Official sale prices are downloaded with `npm run fetch:statfin` and stored in the app with their date. Statistics Finland
updates the postal code figures about once a year and the city index every quarter, so run it again after each release.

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
npm run build:vendor # rebuilds web/vendor/pathtracer.js (only after changing its version)
npm run fetch:statfin # refreshes official sale prices from Statistics Finland
npm run build:assets # rebuilds web/assets (materials, furniture models, window view)
npm run test:ui      # builds, then drives the whole app in Chromium with a stand-in for Claude
npm run serve        # http://localhost:4173 (needs internet for three.js and preact from the CDN)
```

## Code

```
web/js/engine.js    costs, value added, Finnish deal maths, risk flags (pure)
web/js/layout.js    floor plan from size and layout such as "3h+k+s" (pure)
web/js/catalog.js   unit prices
web/js/materials.js materials, colours and appliances
web/js/edit.js      moving and resizing rooms (pure)
web/js/arrange.js   where furniture goes (pure)
web/js/live.js      web price and market checks (pure)
web/js/photo.js     the ray-traced Photo
web/js/clean.js     removes the grain from it
web/js/statfin.js   official sale prices near a home (pure; figures in statfin-data.js)
web/js/assets.js    loads and tints photographed materials and furniture models
web/js/data.js      demo projects
web/js/scene.js     3D walls, doors, camera and light
web/js/furniture.js fixtures and furniture per room
web/js/shapes.js    materials and geometry
web/js/textures.js  floors, tiles, fabric and other surfaces, made from the photographed materials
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
- The Photo button ray traces the 3D model. Kitchens, bathrooms, beds and sofas are still modelled in code; other
  furniture is scanned or hand-modelled. It is slow on weak graphics hardware.

## Sources

- Sale prices: Statistics Finland, prices of old dwellings in housing companies (tables 13mu, 15iv, 15is), CC BY 4.0.
- Materials, furniture models and the window view: [Poly Haven](https://polyhaven.com), CC0. The view is not the home's real view.

The earlier server-based version (accounts, workspaces, PostgreSQL) is on the branch
`claude/phase-2-cost-estimator` and can be the base for the sellable product.
