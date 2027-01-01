// Builds both versions of the app from web/:
//   dist/web/            what gets published: a few files, libraries included, so there is little that can fail to download
//   dist/FlipWise.html   the whole app in one file that opens by double-click, without a connection
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path) => readFile(at(path), "utf8");

// While developing, the browser loads these from a CDN; the builds carry the same versions from npm.
const LIBRARIES = {
  "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js": "node_modules/three/build/three.module.min.js",
  "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js": "node_modules/htm/preact/standalone.module.js",
};
const PDF_URL = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
const SOURCE = '<script>\n// Starts the app.', STYLES = '<link rel="stylesheet" href="styles.css">';

const libraries = {
  name: "local-libraries",
  setup(build) {
    build.onResolve({ filter: /^https:\/\// }, ({ path }) => {
      if (!LIBRARIES[path]) throw new Error(`No local copy for ${path}`);
      return { path: at(LIBRARIES[path]) };
    });
  },
};
/** Change a source file while it is being bundled. `replacements` is [text, new text] or the whole new contents. */
const swap = (file, replacements) => ({
  name: `swap-${file}`,
  setup(build) {
    build.onLoad({ filter: new RegExp(`/js/${file.replace(".", "\\.")}$`) }, async ({ path }) => {
      if (typeof replacements === "string") return { contents: replacements };
      let contents = await readFile(path, "utf8");
      for (const [from, to] of replacements) {
        if (!contents.includes(from)) throw new Error(`${file} no longer contains ${from}`);
        contents = contents.replace(from, to);
      }
      return { contents };
    });
  },
});
const bundle = async (options) => (await esbuild.build({ bundle: true, minify: true, charset: "utf8", write: false, format: "esm", target: "es2020", legalComments: "inline", ...options, plugins: options.plugins || [libraries] })).outputFiles[0].text;
const size = (text) => `${(Buffer.byteLength(text) / 1024 / 1024).toFixed(1)} MB`;

const [page, css, jspdf] = await Promise.all([read("web/index.html"), read("web/styles.css"), read("node_modules/jspdf/dist/jspdf.umd.min.js")]);
if (!page.includes(SOURCE) || !page.includes(STYLES)) throw new Error("index.html has changed: update scripts/build.mjs");
const names = await readdir(at("web/assets"));

/* ------------------------------------------------------------ the published version */

const placed = [
  libraries,
  swap("load3d.js", [["../vendor/pathtracer.js", "./pathtracer.js"]]),
  swap("asset-files.js", [["../assets/", "./assets/"]]),
  swap("pdf.js", [[PDF_URL, "./jspdf.js"]]),
];
// The ray tracer has to use the three.js that is already running.
const sharedThree = {
  name: "shared-three",
  setup(build) {
    build.onResolve({ filter: /^https:\/\/.*\/three@/ }, () => ({ path: "three", namespace: "shared" }));
    build.onLoad({ filter: /.*/, namespace: "shared" }, () => ({ contents: "module.exports = globalThis.__flipwiseThree;" }));
  },
};
const [app, view, tracer] = await Promise.all([
  bundle({ entryPoints: [at("web/js/main.js")], plugins: placed }),
  bundle({ entryPoints: [at("web/js/three-d.js")], plugins: placed }),
  bundle({ entryPoints: [at("web/vendor/pathtracer.js")], plugins: [sharedThree] }),
]);
await rm(at("dist/web"), { recursive: true, force: true });
await mkdir(at("dist/web/assets"), { recursive: true });
await Promise.all([
  writeFile(at("dist/web/index.html"), page.replace(STYLES, () => `<style>\n${css}</style>`).replace('"js/main.js"', '"app.js"')),
  writeFile(at("dist/web/app.js"), app),
  writeFile(at("dist/web/three-d.js"), view),
  writeFile(at("dist/web/pathtracer.js"), tracer),
  writeFile(at("dist/web/jspdf.js"), jspdf),
  ...names.map((name) => cp(at(`web/assets/${name}`), at(`dist/web/assets/${name}`))),
]);
console.log(`dist/web/            app.js ${size(app)}, three-d.js ${size(view)}, pathtracer.js ${size(tracer)}, ${names.length} asset files`);

/* ------------------------------------------------------------ the single file */

const files = {};
for (const name of names) files[name] = `data:${name.endsWith(".json") ? "application/json" : "image/jpeg"};base64,${await readFile(at(`web/assets/${name}`), "base64")}`;
const whole = await bundle({
  entryPoints: [at("web/js/main.js")],
  format: "iife",
  plugins: [
    libraries,
    swap("load3d.js", 'export const load3D = () => import("./three-d.js");\nexport const loadTracer = () => import("../vendor/pathtracer.js");'),
    swap("asset-files.js", `const files = ${JSON.stringify(files)};\nexport const assetUrl = (name) => files[name];`),
  ],
});
const inline = (code) => code.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const start = page.indexOf(SOURCE), end = page.indexOf("</script>", start) + "</script>".length;
const single = (page.slice(0, start) + `<script>${inline(jspdf)}</script>\n<script>${inline(whole)}</script>` + page.slice(end)).replace(STYLES, () => `<style>\n${css}</style>`);
await writeFile(at("dist/FlipWise.html"), single);
console.log(`dist/FlipWise.html   ${size(single)}`);
