// Bundles the ray tracer used by the Photo button into one file that imports three.js from the same CDN as the app.
// Run after changing its version: npm run build:vendor. The output is committed.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
const licence = async (name) => `/*! ${name}\n${await readFile(`${root}node_modules/${name}/LICENSE`, "utf8")}*/`;

await esbuild.build({
  stdin: { contents: 'export { WebGLPathTracer, DenoiseMaterial } from "three-gpu-pathtracer";\nexport { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";', resolveDir: root },
  bundle: true,
  minify: true,
  format: "esm",
  outfile: `${root}web/vendor/pathtracer.js`,
  banner: { js: `${await licence("three-gpu-pathtracer")}\n${await licence("three-mesh-bvh")}` },
  plugins: [{
    name: "three-from-cdn",
    setup(build) {
      build.onResolve({ filter: /^three$/ }, () => ({ path: THREE_URL, external: true }));
      // Scenes in this three.js release have no rotation for their sky and reflections, which the tracer expects.
      build.onLoad({ filter: /WebGLPathTracer\.js$/ }, async ({ path }) => {
        let source = await readFile(path, "utf8");
        for (const name of ["backgroundRotation", "environmentRotation"]) {
          const found = `makeRotationFromEuler( scene.${name} )`;
          if (!source.includes(found)) throw new Error(`Patch no longer applies: ${name}`);
          source = source.replace(found, `makeRotationFromEuler( scene.${name} || { x: 0, y: 0, z: 0, order: "XYZ" } )`);
        }
        return { contents: source, loader: "js" };
      });
      build.onResolve({ filter: /^xatlas-web$/ }, () => ({ path: "xatlas-web", namespace: "empty" }));
      build.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "export default {};" }));
    },
  }],
});
console.log("web/vendor/pathtracer.js");
