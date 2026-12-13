// End-to-end check of Careful mode in a real, headless Chromium: the unpacked
// extension in a throwaway profile, a local page on 127.0.0.1, and this script
// playing the native host by calling the service worker's methods. Run with
// `pnpm test:e2e` (or `node test/e2e/careful.e2e.mjs`). It finds Playwright's
// bundled Chromium, or takes AFAR_E2E_CHROMIUM. Chromium is driven over a pipe
// (no debugging port) and never shows a window. The extension loads without
// its key and native messaging, checked before Chromium starts, so this
// profile can never start an installed Afar helper (manifest-guard.mjs).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { assertSafeExtension, testManifest } from "./manifest-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SESSION = { id: "e2e-1", title: "E2E" };

/** The page: a To combobox labelled "Send", a body, a plain button, a Send form and a Pay form. */
const PAGE = `<!doctype html><title>Compose</title>
<label for="to">Send</label><input id="to" role="combobox">
<textarea id="body"></textarea>
<button id="open" type="button">Open compose</button>
<form method="post" action="/send"><button id="send" type="submit">Send</button></form>
<form method="post" action="/pay"><button id="pay" type="submit">Pay now</button></form>
<script>
  const beacon = (what) => navigator.sendBeacon("/beacon?" + what, "x");
  document.getElementById("to").addEventListener("input", () => { beacon("typed"); fetch("/autosave", { method: "POST", body: "draft" }); });
  document.getElementById("open").addEventListener("click", () => beacon("clicked"));
</script>`;

function chromium() {
  if (process.env.AFAR_E2E_CHROMIUM) return process.env.AFAR_E2E_CHROMIUM;
  const base = join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? "", ".cache"), "ms-playwright");
  const builds = existsSync(base) ? readdirSync(base).filter((name) => /^chromium-\d+$/.test(name)).sort().reverse() : [];
  for (const name of builds) {
    for (const path of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe", "chrome-linux/chrome", "chrome-linux64/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"]) {
      if (existsSync(join(base, name, path))) return join(base, name, path);
    }
  }
  throw new Error("No Chromium found: install Playwright's or set AFAR_E2E_CHROMIUM");
}

/** The unpacked extension with the test entry as its service worker, without its key and native messaging. */
async function extensionFolder(work) {
  const folder = join(work, "extension");
  mkdirSync(folder);
  await build({ entryPoints: [join(root, "test/e2e/entry.ts")], outfile: join(folder, "background.js"), bundle: true, format: "iife", target: "chrome125", logLevel: "warning" });
  await build({ entryPoints: [join(root, "src/popup/popup.ts")], outfile: join(folder, "popup.js"), bundle: true, format: "iife", target: "chrome125", logLevel: "warning" });
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  writeFileSync(join(folder, "manifest.json"), JSON.stringify(testManifest(manifest)));
  for (const path of ["_locales", "icons"]) cpSync(join(root, path), join(folder, path), { recursive: true });
  for (const file of ["popup.html", "popup.css"]) cpSync(join(root, "src/popup", file), join(folder, file));
  return folder;
}

/** Requests the page sent, as the server saw them. */
function startServer() {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push(`${request.method} ${request.url}`);
    request.resume();
    response.setHeader("content-type", "text/html");
    response.end(request.url === "/compose" ? PAGE : "ok");
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ server, seen, origin: `http://127.0.0.1:${server.address().port}` })));
}

/** CDP over --remote-debugging-pipe: fd 3 to Chromium, fd 4 back, NUL-separated JSON. */
function connect(child) {
  let next = 1;
  let buffer = "";
  const waiting = new Map();
  child.stdio[4].on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    for (let end = buffer.indexOf("\0"); end >= 0; end = buffer.indexOf("\0")) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const pending = waiting.get(message.id);
      if (!pending) continue;
      waiting.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    }
  });
  return (method, params = {}, sessionId) =>
    new Promise((resolveCall, reject) => {
      const id = next++;
      waiting.set(id, { resolve: resolveCall, reject });
      child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }) + "\0");
    });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function main() {
  const work = mkdtempSync(join(tmpdir(), "afar-e2e-"));
  const { server, seen, origin } = await startServer();
  const folder = await extensionFolder(work);
  assertSafeExtension(folder);
  const child = spawn(chromium(), [
    "--headless=new", `--user-data-dir=${join(work, "profile")}`, "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
    `--disable-extensions-except=${folder}`, `--load-extension=${folder}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const cdp = connect(child);
  try {
    /** The extension's service worker, attached once its script has run. */
    async function worker() {
      // Without the key the id is Chromium's choice, and Chromium runs component extensions of its own: ours is the one named Afar.
      const checked = new Set();
      for (let tries = 0; tries < 100; tries++) {
        const { targetInfos } = await cdp("Target.getTargets");
        for (const found of targetInfos.filter((t) => t.type === "service_worker" && t.url.startsWith("chrome-extension://") && !checked.has(t.targetId))) {
          const { sessionId } = await cdp("Target.attachToTarget", { targetId: found.targetId, flatten: true });
          const named = await cdp("Runtime.evaluate", { expression: "chrome.runtime.getManifest().short_name", returnByValue: true }, sessionId).catch(() => null);
          // A worker that cannot answer yet is asked again next round.
          if (typeof named?.result?.value !== "string") continue;
          checked.add(found.targetId);
          if (named.result.value !== "Afar") continue;
          // Attached before its script ran: wait until the worker has set itself up.
          for (let waits = 0; waits < 100; waits++) {
            const { result } = await cdp("Runtime.evaluate", { expression: "typeof afar", returnByValue: true }, sessionId);
            if (result.value === "object") return sessionId;
            await sleep(100);
          }
        }
        await sleep(100);
      }
      throw new Error("the extension's service worker never started");
    }
    const session = await worker();
    /** One method of the extension, as the native host calls it. */
    async function call(method, params = {}) {
      const expression = `afar.ready.then(() => afar.methods.get(${JSON.stringify(method)})(${JSON.stringify(params)})).then(r => ({ ok: r }), e => ({ error: String(e && e.message || e) }))`;
      const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, session);
      if (exceptionDetails) throw new Error(`${method}: ${exceptionDetails.text}`);
      if (result.value?.error) throw new Error(`${method}: ${result.value.error}`);
      return result.value?.ok;
    }
    const { tabId } = await call("tabs.open", { url: `${origin}/compose`, session: SESSION });
    await sleep(1_000);
    const send = (method, params, step) => call("cdp.send", { tabId, method, params, sessionId: SESSION.id, ...(step && { step }) });
    async function nodeOf(selector) {
      const { root: document } = await send("DOM.getDocument", {});
      return (await send("DOM.querySelector", { nodeId: document.nodeId, selector })).nodeId;
    }
    async function type(selector, text, step) {
      await send("DOM.focus", { nodeId: await nodeOf(selector) });
      await send("Input.insertText", { text }, step);
    }
    async function click(selector, step) {
      const { model } = await send("DOM.getBoxModel", { nodeId: await nodeOf(selector) });
      const [x1, y1, , , x3, y3] = model.content;
      const point = { x: (x1 + x3) / 2, y: (y1 + y3) / 2 };
      await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 }, step);
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 }, step);
    }
    const sent = (line) => seen.includes(line);
    const until = async (check, ms = 5_000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (check()) return true;
      return check();
    };

    // 1. Careful mode is off by default: nothing is held, beacons and posts go at once, and a step waits for nothing.
    assert.deepEqual(await call("careful.get"), { on: false, sites: [], actions: [] });
    const timed = async (step) => {
      const started = performance.now();
      await step();
      return Math.round(performance.now() - started);
    };
    const typing = await timed(() => type("#to", "friend@example.com"));
    const clicking = await timed(() => click("#open"));
    console.log(`# default mode: type ${typing} ms (4 calls), click ${clicking} ms (5 calls)`);
    assert.ok(typing < 300 && clicking < 300, "no quiet window in default mode");
    assert.ok(await until(() => sent("POST /beacon?typed") && sent("POST /autosave") && sent("POST /beacon?clicked")), "beacons and the autosave arrive");
    assert.deepEqual(await call("fetch.held", { tabId, waitMs: 0 }), { held: [] });
    console.log("ok 1 - default mode holds nothing");

    // 2. Careful mode on: after ordinary steps (typing, a plain click) beacons still flow, nothing is held.
    await call("careful.set", { on: true });
    seen.length = 0;
    await type("#to", "x", "ordinary");
    await click("#open", "ordinary");
    assert.ok(await until(() => sent("POST /beacon?typed") && sent("POST /autosave") && sent("POST /beacon?clicked")), "beacons flow after ordinary steps");
    assert.deepEqual(await call("fetch.held", { tabId, waitMs: 12_000 }), { held: [] });
    console.log("ok 2 - careful mode lets beacons and autosaves through after typing and a plain click");

    // 3. A Send press the mod did not call ordinary holds the form's POST until the answer; then it goes.
    await click("#send");
    const held = (await call("fetch.held", { tabId, waitMs: 12_000 })).held;
    assert.deepEqual(held.map((h) => [h.method, new URL(h.url).pathname, h.kind]), [["POST", "/send", "form"]]);
    assert.ok(!sent("POST /send"), "the form waits for the answer");
    assert.deepEqual(await call("fetch.decide", { holdIds: held.map((h) => h.holdId), allow: true }), { outcomes: { [held[0].holdId]: "sent" } });
    assert.ok(await until(() => sent("POST /send")), "the form went after the yes");
    console.log("ok 3 - a risky Send press is held and asked once");

    // 4. "Always allow send on this site": remembered; the mod then sends the press as ordinary, and only the form is held for it to let go.
    await call("careful.remember", { kind: "send", host: "127.0.0.1" });
    await call("careful.remember", { site: "127.0.0.1" });
    await call("tabs.navigate", { tabId, url: `${origin}/compose`, sessionId: SESSION.id });
    await click("#send", "ordinary");
    const again = (await call("fetch.held", { tabId, waitMs: 12_000 })).held;
    assert.deepEqual(again.map((h) => h.kind), ["form"]);
    await call("fetch.decide", { holdIds: again.map((h) => h.holdId), allow: true });
    console.log("ok 4 - Always allow send is kept, and the remembered press holds only the form");

    // 5. A new session: the site and the kind are still remembered, in the profile's own storage.
    await call("session.end", { sessionId: SESSION.id, keep: [] });
    const stored = await cdp("Runtime.evaluate", { expression: "chrome.storage.local.get(['careful', 'trusted'])", awaitPromise: true, returnByValue: true }, session);
    assert.deepEqual(stored.result.value, { careful: true, trusted: { sites: ["127.0.0.1"], actions: ["send 127.0.0.1"] } });
    assert.deepEqual(await call("careful.get"), { on: true, sites: ["127.0.0.1"], actions: [{ kind: "send", host: "127.0.0.1" }] });
    console.log("ok 5 - remembered answers last across a new session, kept in the profile's storage");

    // 6. Payments always ask: the extension never keeps an Always allow for them.
    await assert.rejects(call("careful.remember", { kind: "pay", host: "127.0.0.1" }), /always ask/);
    console.log("ok 6 - a payment is never remembered");

    // 7. Careful mode off again: no site question in the mod, and nothing held here.
    await call("careful.set", { on: false });
    const { tabId: second } = await call("tabs.open", { url: `${origin}/compose`, session: SESSION });
    await sleep(1_000);
    seen.length = 0;
    const { root: document } = await call("cdp.send", { tabId: second, method: "DOM.getDocument", params: {}, sessionId: SESSION.id });
    const pay = (await call("cdp.send", { tabId: second, method: "DOM.querySelector", params: { nodeId: document.nodeId, selector: "#pay" }, sessionId: SESSION.id })).nodeId;
    const { model } = await call("cdp.send", { tabId: second, method: "DOM.getBoxModel", params: { nodeId: pay }, sessionId: SESSION.id });
    const point = { x: (model.content[0] + model.content[4]) / 2, y: (model.content[1] + model.content[5]) / 2 };
    for (const type of ["mousePressed", "mouseReleased"]) {
      await call("cdp.send", { tabId: second, method: "Input.dispatchMouseEvent", params: { type, ...point, button: "left", clickCount: 1 }, sessionId: SESSION.id });
    }
    assert.ok(await until(() => sent("POST /pay")), "off, Claude decides: the press goes straight through");
    console.log("ok 7 - with Careful mode off the extension holds nothing");
  } finally {
    // Closed as Chromium closes itself, so its helper processes let go of the throwaway profile before it is removed.
    await Promise.race([cdp("Browser.close").catch(() => undefined), sleep(2_000)]);
    child.kill();
    server.close();
    await sleep(500);
    try {
      rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      // A file Windows still holds is no failure of Careful mode: the folder is named instead.
      console.log(`# could not remove ${work} (${error.code}); delete it by hand`);
    }
  }
}

main().then(
  () => console.log("e2e passed"),
  (error) => {
    console.error(error);
    process.exitCode = 1;
  },
);
