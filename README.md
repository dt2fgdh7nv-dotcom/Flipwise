# FlipWise (demo)

A demo of a tool for flipping apartments and rowhouses in Finland: a 3D model of the home with before/after,
renovation cost and value, a money model, a client report and an AI assistant. All properties are fictional.

> Estimates only — verify with a tax advisor, isännöitsijä, and licensed professionals.

## What is in it

| Screen | What you can do |
|---|---|
| 3D studio | Spin the home, view the floor plan, walk inside, wipe between today and after, switch style, toggle renovations per room |
| Edit layout | Draw the home as it is today and as it will be. Add a separate WC, utility room, closet, study and more; draw rooms by dragging; split them; make them L-shaped; drag rooms, walls, corners, doors and windows; move, turn, add and remove furniture. Moving walls and adding wet rooms is costed and flagged |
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
| `dist/FlipWise.html` (made by `npm run build`) | One file that opens by double-click and works offline. No AI; everything else works |

Changes are saved separately in each of these; they do not sync.

## Development

Plain HTML, CSS and ES modules in `web/`. `npm run build` packs them into `dist/web/`, which is what goes on claude.ai:
a handful of files instead of more than a hundred, so that it loads on a phone. Publish `dist/web/`, not `web/`.

```bash
npm install
npm test             # engine and floor-plan tests
npm run build        # makes dist/web/ (for the web) and dist/FlipWise.html (one offline file)
npm run build:vendor # rebuilds web/vendor/pathtracer.js (only after changing its version)
npm run fetch:statfin # refreshes official sale prices from Statistics Finland
npm run build:assets # rebuilds web/assets (materials, furniture models, window view)
npm run test:ui      # builds, then drives the built app in Chromium, three parts at a time (node tests/ui/phone.mjs runs one)
npm run serve        # http://localhost:4173, unbuilt (needs internet for three.js and preact from the CDN)
```

### Staying light on phones

- One 3D view for the whole app (`three-d.js`, `viewer.js`). Report pictures and Photo use the same one.
- Textures go to the graphics card as soon as they are made and their canvases are emptied (`gpu.js`). Phones get smaller ones.
- Pictures and models come in five groups plus the window view; only the groups a home needs are fetched first (`assets.js`).
- Every download is tried several times (`retry.js`, and the start script in `index.html`). Without the pictures the app
  draws simpler materials; without the 3D part, costs and money still work and there is a Try again button.
- If the phone takes the graphics memory back, the view starts again by itself with a lower resolution.
- `tests/ui/phone.mjs` guards all of this on an emulated phone.

## Code

```
web/js/engine.js    costs, value added, Finnish deal maths, risk flags (pure)
web/js/layout.js    floor plan from size and layout such as "3h+k+khh+wc+s", doors and windows (pure)
web/js/catalog.js   unit prices
web/js/materials.js materials, colours and appliances
web/js/edit.js      adding, drawing, splitting, moving and resizing rooms (pure)
web/js/arrange.js   where furniture goes (pure)
web/js/live.js      web price and market checks (pure)
web/js/photo.js     the ray-traced Photo
web/js/clean.js     removes the grain from it
web/js/statfin.js   official sale prices near a home (pure; figures in statfin-data.js)
web/js/assets.js    loads and tints photographed materials and furniture models
web/js/data.js      demo projects
web/js/viewer.js    the 3D view: camera, light, drawing, recovery
web/js/three-d.js   the part with three.js in it, loaded after the page (load3d.js)
web/js/gpu.js       keeps track of textures and materials on the graphics card
web/js/scene.js     3D walls, floors and doors
web/js/furniture.js fixtures and furniture per room
web/js/shapes.js    materials and geometry
web/js/textures.js  floors, tiles, fabric and other surfaces, made from the photographed materials
scripts/build.mjs   packs the app for the web and into one HTML file
web/js/ai.js        what the assistant is told and may change
web/js/views/       screens
```

## What is a demo shortcut

This is for showing the idea, not yet a product to sell:

- No accounts or shared database. Changes are saved in the viewer's browser only.
- Floor plans are generated from size and layout, not measured from real drawings.
- Renovation prices are provisional estimates, including those for a separate WC, a utility room and a new drain. "Value added" per renovation is an assumption in `engine.js`.
- Comparable sales are fictional. A real product needs a licensed data source.
- The Photo button ray traces the 3D model. Kitchens, bathrooms, beds and sofas are still modelled in code; other
  furniture is scanned or hand-modelled. It is slow on weak graphics hardware.

## Sources

- Sale prices: Statistics Finland, prices of old dwellings in housing companies (tables 13mu, 15iv, 15is), CC BY 4.0.
- Materials, furniture models and the window view: [Poly Haven](https://polyhaven.com), CC0. The view is not the home's real view.

The earlier server-based version (accounts, workspaces, PostgreSQL) is on the branch
`claude/phase-2-cost-estimator` and can be the base for the sellable product.
