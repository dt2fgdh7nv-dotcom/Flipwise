// Runs the browser tests, a few at a time. Each part opens its own browser, so they don't depend on each other.
// Run one part with: node tests/ui/phone.mjs
import { spawn } from "node:child_process";
import { cpus } from "node:os";

const PARTS = ["levels", "phone", "editor", "file", "studio", "pages", "photo", "rooms", "ai"];
const wanted = process.argv.slice(2), queue = wanted.length ? wanted : PARTS;
let failed = false;

const run = (part) => new Promise((resolve) => {
  const child = spawn(process.execPath, [new URL(`ui/${part}.mjs`, import.meta.url).pathname], { stdio: ["ignore", "pipe", "pipe"] });
  const from = Date.now();
  let out = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => { out += d; });
  child.on("close", (code) => {
    failed ||= code !== 0;
    console.log(`== ${part} (${Math.round((Date.now() - from) / 1000)} s)\n${out.trimEnd()}`);
    resolve();
  });
});
const worker = async () => { while (queue.length) await run(queue.shift()); };
await Promise.all(Array.from({ length: Math.max(1, Math.min(3, cpus().length - 1)) }, worker));
process.exit(failed ? 1 : 0);
