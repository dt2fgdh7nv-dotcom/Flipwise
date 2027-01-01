// Packs the whole app, libraries included, into one file that opens by double-click: dist/FlipWise.html
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

// The web version loads these from a CDN; the single file carries the same versions from npm.
const LIBRARIES = {
  "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js": "node_modules/three/build/three.module.min.js",
  "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js": "node_modules/htm/preact/standalone.module.js",
};
const local = {
  name: "local-libraries",
  setup(build) {
    build.onResolve({ filter: /^https:\/\// }, ({ path }) => {
      if (!LIBRARIES[path]) throw new Error(`No local copy for ${path}`);
      return { path: at(LIBRARIES[path]) };
    });
    // Materials, models and the window view travel inside the file.
    build.onLoad({ filter: /asset-files\.js$/ }, async () => {
      const files = {};
      for (const name of await readdir(at("web/assets")))
        files[name] = `data:${name.endsWith(".json") ? "application/json" : "image/jpeg"};base64,${await readFile(at(`web/assets/${name}`), "base64")}`;
      return { contents: `const files = ${JSON.stringify(files)};\nexport const assetUrl = (name) => files[name];` };
    });
  },
};

const bundle = await esbuild.build({ entryPoints: [at("web/js/main.js")], bundle: true, minify: true, format: "iife", charset: "utf8", write: false, plugins: [local] });
const inline = (code) => code.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const [page, css, jspdf] = await Promise.all(["web/index.html", "web/styles.css", "node_modules/jspdf/dist/jspdf.umd.min.js"].map((f) => readFile(at(f), "utf8")));

const parts = [
  ['<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`],
  ['<script type="module" src="js/main.js"></script>', () => `<script>${inline(jspdf)}</script>\n<script>${inline(bundle.outputFiles[0].text)}</script>`],
];
let html = page;
for (const [tag, replacement] of parts) {
  if (!html.includes(tag)) throw new Error(`index.html no longer contains ${tag}`);
  html = html.replace(tag, replacement);
}
await mkdir(at("dist"), { recursive: true });
await writeFile(at("dist/FlipWise.html"), html);
console.log(`dist/FlipWise.html  ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(1)} MB`);
