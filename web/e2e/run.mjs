import { readdir } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright";
import { serve } from "./serve.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const engines = { chromium, webkit };
let selectedEngines = Object.keys(engines);
let dist = join(root, "../dist");
const filters = [];
const args = process.argv.slice(2);
while (args.length) {
  const arg = args.shift();
  if (arg === "--engine") {
    const name = args.shift();
    if (!Object.hasOwn(engines, name)) throw new Error("--engine requires chromium or webkit");
    selectedEngines = [name];
  } else if (arg === "--dist") {
    if (!args[0]) throw new Error("--dist requires a built web directory");
    dist = resolve(args.shift());
  } else if (arg.startsWith("-")) {
    throw new Error(`Unknown option: ${arg}`);
  } else {
    filters.push(arg.replace(/\.mjs$/, ""));
  }
}

const suites = [];
for (const dir of await readdir(root, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  for (const file of await readdir(join(root, dir.name))) {
    if (!file.endsWith(".mjs")) continue;
    const id = dir.name + "/" + file.slice(0, -4);
    if (filters.length && !filters.some(filter => filter === dir.name || filter === id)) continue;
    const { run } = await import(pathToFileURL(join(root, dir.name, file)));
    if (typeof run === "function") suites.push({ id, run });
  }
}
if (!suites.length || filters.some(filter => !suites.some(({ id }) => id === filter || id.startsWith(filter + "/")))) {
  throw new Error(`No runnable suites matched: ${filters.join(", ")}`);
}
suites.sort((a, b) => a.id.localeCompare(b.id));

// Windows WebKit can exit without completing Playwright's close handshake. The
// process launched for this suite is the completion signal in that case.
async function stopEngine(controller) {
  if (!controller) return;
  const child = controller.process();
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(resolve => child.once("exit", resolve));
  const terminate = () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    console.warn("Forcing shutdown of this suite's browser process");
    void controller.kill().catch(() => child.kill("SIGKILL"));
  };
  const deadline = setTimeout(terminate, 20_000);
  try {
    void controller.close().catch(terminate);
    await exited;
  } finally {
    clearTimeout(deadline);
  }
}

const server = await serve(dist);
let passed = 0;
const failures = [];
try {
  for (const engine of selectedEngines) {
    for (const { id, run } of suites) {
      const label = engine + " " + id;
      const start = performance.now();
      console.log(`RUN  ${label}`);
      let controller;
      let deadline;
      try {
        // Intercepting all pages with context.route disables the browser's HTTP cache.
        // Only loopback bypasses this proxy. The local static server rejects proxy traffic.
        controller = await engines[engine].launchServer({
          headless: true, host: "127.0.0.1", proxy: { server: server.origin, bypass: "127.0.0.1" },
        });
        const browser = await engines[engine].connect(controller.wsEndpoint());
        if (id === suites[0].id) console.log(`Browser: ${engine} ${browser.version()}`);
        const newContext = options => browser.newContext({ serviceWorkers: "block", ...options });
        // Some browser APIs can stall without rejecting. Close this browser and
        // continue with the next independent suite if a renderer stops answering.
        await Promise.race([
          run({ browser: { newContext }, origin: server.origin, engine, builtAssets: server.assets }),
          new Promise((_, reject) => {
            deadline = setTimeout(() => reject(new Error(`${label} exceeded 12 minutes`)), 12 * 60_000);
          }),
        ]);
        passed++;
        console.log(`PASS ${label} (${((performance.now() - start) / 1000).toFixed(1)}s)`);
      } catch (error) {
        failures.push(label);
        console.error(`FAIL ${label}\n`, error);
      } finally {
        clearTimeout(deadline);
        await stopEngine(controller);
      }
    }
  }
} finally {
  await server.close();
}
console.log(`Browser suites: ${passed} passed, ${failures.length} failed.`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
