// Headless check of Claude's cursor and frame (src/content/overlay.ts) in real
// Chromium, with the extension's own worker driving a local page:
//
//   node test/overlay.e2e.mjs [folder for screenshots]
//
// Chromium comes from AFAR_CHROME, else Playwright's newest download. The
// extension is built into a temp folder without its key and without native
// messaging (checked before Chromium starts), so this profile can never start
// an installed Afar helper.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { build } from "esbuild";
import { assertSafeExtension, testManifest } from "./e2e/manifest-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const shots = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), "afar-overlay-shots-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
  if (!ok) failures.push(name);
}

function findChromium() {
  if (process.env.AFAR_CHROME) return process.env.AFAR_CHROME;
  const cache = process.platform === "win32" ? join(process.env.LOCALAPPDATA ?? "", "ms-playwright") : process.platform === "darwin" ? join(homedir(), "Library/Caches/ms-playwright") : join(homedir(), ".cache/ms-playwright");
  const builds = existsSync(cache) ? readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9))) : [];
  const inner = { win32: "chrome-win64/chrome.exe", darwin: "chrome-mac/Chromium.app/Contents/MacOS/Chromium", linux: "chrome-linux/chrome" }[process.platform];
  const found = builds.map((d) => join(cache, d, inner)).find(existsSync);
  if (!found) throw new Error("No Chromium: set AFAR_CHROME or install Playwright's chromium");
  return found;
}

async function buildExtension() {
  const out = mkdtempSync(join(tmpdir(), "afar-overlay-ext-"));
  const overlay = await build({ entryPoints: [join(root, "src/content/overlay.ts")], bundle: true, write: false, format: "iife", target: "chrome125", minify: true, charset: "utf8", logLevel: "warning" });
  await build({
    entryPoints: { background: join(root, "test/e2e-background.ts") },
    define: { __AFAR_OVERLAY__: JSON.stringify(overlay.outputFiles[0].text) },
    outdir: out, bundle: true, format: "iife", target: "chrome125", charset: "utf8", logLevel: "warning",
  });
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  writeFileSync(join(out, "manifest.json"), JSON.stringify(testManifest(manifest)));
  for (const path of ["_locales", "icons"]) cpSync(join(root, path), join(out, path), { recursive: true });
  return out;
}

const PAGE = `<!doctype html><meta charset=utf-8><title>Inbox</title>
<style>body{margin:0;font:16px system-ui,sans-serif;background:#fff;color:#222}h1{margin:16px 24px;font-size:22px}
p{margin:0 24px;color:#666}#send{position:absolute;left:560px;top:300px;width:170px;height:44px;font-size:15px}
#subject{position:absolute;left:80px;top:420px;width:300px;height:32px;font-size:15px}
#top{position:absolute;left:calc(50% - 40px);top:6px;width:80px;height:30px}
iframe{position:absolute;left:820px;top:440px;width:300px;height:120px;border:1px solid #ccc}</style>
<h1>Inbox</h1><p>A local page for the overlay test.</p>
<button id=send>Gửi email này</button><input id=subject aria-label="Chủ đề"><button id=top>Top</button>
<iframe src="/frame"></iframe>
<script>window.log=[];addEventListener('click',e=>log.push({type:'click',id:e.target.id,tag:e.target.tagName,x:e.clientX,y:e.clientY,t:Date.now()}),true)</script>`;
const FRAME = `<!doctype html><meta charset=utf-8><body style="margin:0"><button id=inner style="margin:30px;width:140px;height:34px">Inside frame</button>
<script>addEventListener('click',e=>parent.log.push({type:'frame-click',id:e.target.id}),true)</script>`;
const STRICT = `<!doctype html><meta charset=utf-8><title>Strict</title><h1>Strict CSP</h1><label><input type=checkbox id=agree>I agree</label>`;

function startServer() {
  const server = http.createServer((req, res) => {
    const send = (body, headers = {}) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8", ...headers }); res.end(body); };
    if (req.url === "/") return send(PAGE);
    if (req.url === "/frame") return send(FRAME);
    if (req.url === "/csp") return send(STRICT, { "content-security-policy": "default-src 'none'" });
    res.writeHead(404);
    res.end();
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

async function startChrome(extension) {
  assertSafeExtension(extension);
  const profile = mkdtempSync(join(tmpdir(), "afar-overlay-profile-"));
  const chrome = spawn(findChromium(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--window-size=1280,800", "--disable-features=DisableLoadExtensionCommandLineSwitch", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "about:blank"], { stdio: "ignore" });
  let wsUrl;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    await sleep(100);
    try {
      const [port, path] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n");
      wsUrl = `ws://127.0.0.1:${port}${path}`;
    } catch {}
  }
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const waiting = new Map();
  const events = [];
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) waiting.get(message.id)(message), waiting.delete(message.id);
    else if (message.method) events.push({ ...message, at: Date.now() });
  });
  const call = (method, params = {}, sessionId) =>
    new Promise((r, reject) => {
      const message = { id: ++id, method, params, ...(sessionId && { sessionId }) };
      waiting.set(message.id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : r(m.result)));
      ws.send(JSON.stringify(message));
    });
  const close = async () => {
    await call("Browser.close").catch(() => {});
    chrome.kill();
    await sleep(300);
    removeProfile(profile);
  };
  return { call, close, events };
}

/** A file Windows still holds after Chromium exits is no failure of the overlay: the folder is named instead. */
function removeProfile(profile) {
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.log(`     could not remove ${profile} (${error.code}); delete it by hand`);
  }
}

/** Evaluates in a target's main world. */
function evaluator(call, sessionId) {
  return async (expression) => {
    const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
}

async function worker(call) {
  for (let i = 0; i < 50; i++) {
    const { targetInfos } = await call("Target.getTargets");
    // Chromium runs component extensions of its own too: ours is the one named Afar.
    for (const sw of targetInfos.filter((t) => t.type === "service_worker" && t.url.startsWith("chrome-extension://"))) {
      const ev = evaluator(call, (await call("Target.attachToTarget", { targetId: sw.targetId, flatten: true })).sessionId);
      if ((await ev("chrome.runtime.getManifest().short_name").catch(() => "")) === "Afar") return ev;
    }
    await sleep(100);
  }
  throw new Error("no extension worker");
}

/** The pixel at x,y of a PNG screenshot, as [r, g, b]. */
function pixel(base64, x, y) {
  const png = Buffer.from(base64, "base64");
  let pos = 8;
  let width = 0;
  let colorType = 0;
  const idat = [];
  while (pos < png.length) {
    const length = png.readUInt32BE(pos);
    const type = png.toString("ascii", pos + 4, pos + 8);
    const data = png.subarray(pos + 8, pos + 8 + length);
    if (type === "IHDR") (width = data.readUInt32BE(0)), (colorType = data[9]);
    if (type === "IDAT") idat.push(data);
    pos += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  let prev = Buffer.alloc(stride);
  for (let row = 0; row <= y; row++) {
    const filter = raw[row * (stride + 1)];
    const line = Buffer.from(raw.subarray(row * (stride + 1) + 1, (row + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      line[i] = (line[i] + [0, a, b, (a + b) >> 1, paeth][filter]) & 255;
    }
    prev = line;
  }
  return [...prev.subarray(x * bpp, x * bpp + 3)];
}
const isAccent = ([r, g, b]) => g - r > 60 && b - r > 50;

async function main() {
  mkdirSync(shots, { recursive: true });
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const extension = await buildExtension();
  const browser = await startChrome(extension);
  const { call, events } = browser;
  try {
    const ext = await worker(call);
    await ext("afarTest.ready");
    await ext("globalThis.events = []; afarTest.link.emit = (event, data) => events.push({ event, data }); true");
    const method = (name, params) => ext(`afarTest.methods.get(${JSON.stringify(name)})(${JSON.stringify(params)})`);
    const tabId = (await method("tabs.open", { url: `${base}/`, session: { id: "s1", title: "Overlay" } })).tabId;
    await ext(`chrome.tabs.update(${tabId}, { active: true }).then(() => true)`);
    let page;
    for (let i = 0; i < 50 && !page; i++) {
      const { targetInfos } = await call("Target.getTargets");
      page = targetInfos.find((t) => t.type === "page" && t.url === `${base}/`);
      if (!page) await sleep(100);
    }
    const ps = (await call("Target.attachToTarget", { targetId: page.targetId, flatten: true })).sessionId;
    const inPage = evaluator(call, ps);
    for (let i = 0; i < 50 && (await inPage("document.readyState")) !== "complete"; i++) await sleep(100);
    const cdp = (m, params = {}) => method("cdp.send", { tabId, method: m, params });
    const shoot = async (name) => {
      const { data } = await call("Page.captureScreenshot", { format: "png" }, ps);
      if (name) writeFileSync(join(shots, name), Buffer.from(data, "base64"));
      return data;
    };
    const backendId = async (selector, frameSelector) => {
      const { root: doc } = await call("DOM.getDocument", { depth: -1, pierce: true }, ps);
      let scope = doc.nodeId;
      if (frameSelector) {
        const frame = await call("DOM.querySelector", { nodeId: doc.nodeId, selector: frameSelector }, ps);
        const { node } = await call("DOM.describeNode", { nodeId: frame.nodeId, depth: 1, pierce: true }, ps);
        scope = (await call("DOM.requestNode", { objectId: (await call("DOM.resolveNode", { backendNodeId: node.contentDocument.backendNodeId }, ps)).object.objectId }, ps)).nodeId;
      }
      const { nodeId } = await call("DOM.querySelector", { nodeId: scope, selector }, ps);
      return (await call("DOM.describeNode", { nodeId }, ps)).node.backendNodeId;
    };
    const centreOf = async (backendNodeId) => {
      const { model } = await call("DOM.getBoxModel", { backendNodeId }, ps);
      const q = model.content;
      return { x: (q[0] + q[2] + q[4] + q[6]) / 4, y: (q[1] + q[3] + q[5] + q[7]) / 4 };
    };
    /** The overlay's parts, through DevTools' view of the closed shadow root. */
    const overlayPart = async (className) => {
      const { root: doc } = await call("DOM.getDocument", { depth: -1, pierce: true }, ps);
      const walk = (node) => {
        const attributes = node.attributes ?? [];
        if (attributes.includes("class") && attributes[attributes.indexOf("class") + 1] === className) return node;
        for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? []), ...(node.contentDocument ? [node.contentDocument] : [])]) {
          const found = walk(child);
          if (found) return found;
        }
      };
      const found = walk(doc);
      if (!found) return undefined;
      const box = await call("DOM.getBoxModel", { nodeId: found.nodeId }, ps).catch(() => undefined);
      const text = found.children?.find((c) => c.nodeType === 3)?.nodeValue;
      return { node: found, quad: box?.model.border, text };
    };
    const hostCount = () => inPage("document.querySelectorAll('afar-overlay').length");
    const click = async (point) => {
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await cdp("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type !== "mouseMoved" && { button: "left", clickCount: 1 }) });
      }
    };

    // 1. The cursor glides to the button, then the click lands there.
    const send = await backendId("#send");
    const sendAt = await centreOf(send);
    const subject = await backendId("#subject");
    // The first step in a tab attaches the debugger; the step's own first command would pay that anyway.
    let started = Date.now();
    await method("overlay.step", { tabId, sessionId: "s1", kind: "hover", backendNodeId: subject, name: "Chủ đề" });
    console.log(`     first cue in the tab, attaching included: ${Date.now() - started} ms`);
    await call("Animation.enable", {}, ps);
    // A picture mid-glide, slowed for the picture alone so the capture's own delay cannot miss it.
    await call("Animation.setPlaybackRate", { playbackRate: 0.1 }, ps);
    await method("overlay.step", { tabId, sessionId: "s1", kind: "click", backendNodeId: send, name: "Gửi email này" });
    await shoot("1-click-mid-glide.png");
    await call("Animation.setPlaybackRate", { playbackRate: 1 }, ps);
    await method("overlay.step", { tabId, sessionId: "s1", kind: "hover", backendNodeId: subject, name: "Chủ đề" });
    await sleep(400);
    events.length = 0;
    await inPage("log.length = 0");
    started = Date.now();
    const glided = await method("overlay.step", { tabId, sessionId: "s1", kind: "click", backendNodeId: send, name: "Gửi email này" });
    const cueMs = Date.now() - started;
    const cursorNode = (await overlayPart("cursor")).node.backendNodeId;
    const glides = events.filter((e) => e.method === "Animation.animationStarted" && e.params.animation.source?.backendNodeId === cursorNode && e.at <= started + cueMs);
    await call("Animation.disable", {}, ps);
    const arrived = await overlayPart("cursor");
    const clicksBefore = await inPage("log.filter(e => e.type === 'click').length");
    check("the overlay appears in the page, in a closed shadow root", (await hostCount()) === 1 && (await inPage("document.querySelector('afar-overlay').shadowRoot === null && document.querySelector('afar-overlay').getAttribute('aria-hidden')")) === "true");
    check("the cursor glided (one animation on it, started before the cue answered)", glides.length === 1 && glides[0].params.animation.source.duration === glided.waitMs, glides.map((e) => e.params.animation.source.duration).join());
    check("the cursor is at the button when the cue answers", arrived && Math.abs(arrived.quad[0] - sendAt.x) < 1.5 && Math.abs(arrived.quad[1] - sendAt.y) < 1.5, arrived && `${arrived.quad[0]},${arrived.quad[1]} vs ${sendAt.x},${sendAt.y}`);
    check("the glide lasts 250 to 330 ms and nothing was clicked during it", glided.waitMs >= 250 && glided.waitMs <= 330 && clicksBefore === 0, `waitMs ${glided.waitMs}`);
    check("the label names the step", (await overlayPart("chip"))?.text === "Click · Gửi email này", (await overlayPart("chip"))?.text);
    await click(sendAt);
    await sleep(120);
    await shoot("2-click-ripple.png");
    const clicked = await inPage("log.filter(e => e.type === 'click')");
    check("the page's handler gets the click on the button at its centre", clicked.length === 1 && clicked[0].id === "send" && Math.abs(clicked[0].x - sendAt.x) <= 1 && Math.abs(clicked[0].y - sendAt.y) <= 1, JSON.stringify(clicked));

    // 2. Typing: the label takes the field's accessible name, the caret pulses, the text goes in.
    await method("overlay.step", { tabId, sessionId: "s1", kind: "type", backendNodeId: subject });
    await sleep(150);
    await shoot("3-type-caret.png");
    check("typing names the field from its accessible name", (await overlayPart("chip"))?.text === "Type · Chủ đề", (await overlayPart("chip"))?.text);
    await cdp("DOM.focus", { backendNodeId: subject });
    await cdp("Input.insertText", { text: "Hello" });
    check("the text reaches the field", (await inPage("document.querySelector('#subject').value")) === "Hello");

    // 3. Reads and page text leave the overlay out.
    const tree = await cdp("Accessibility.getFullAXTree", {});
    const ours = tree.nodes.filter((n) => /Claude is using this tab|Type · Chủ đề|^Stop$/.test(String(n.name?.value ?? "")));
    check("browser_read's tree has the overlay only as ignored nodes", ours.every((n) => n.ignored), `${ours.length} nodes, ${ours.filter((n) => !n.ignored).length} shown`);
    const text = await cdp("Runtime.evaluate", { expression: 'document.body ? document.body.innerText : ""', returnByValue: true });
    check("browser_text's page text leaves the overlay out", typeof text.result.value === "string" && text.result.value.includes("Inbox") && !text.result.value.includes("Claude is using"));

    // 4. Screenshots through the extension leave it out, and it shows again after.
    const own = await cdp("Page.captureScreenshot", { format: "png" });
    const after = await shoot();
    check("browser_screenshot hides the frame", !isAccent(pixel(own.data, 1, 400)), String(pixel(own.data, 1, 400)));
    check("the frame shows again after the capture", isAccent(pixel(after, 1, 400)), String(pixel(after, 1, 400)));

    // 5. The pill steps aside for Claude's own click under it; the click reaches the page, and nothing stops.
    const top = await backendId("#top");
    const topAt = await centreOf(top);
    await inPage("log.length = 0");
    await method("overlay.step", { tabId, sessionId: "s1", kind: "click", backendNodeId: top, name: "Top" });
    await click(topAt);
    await sleep(100);
    const topClicks = await inPage("log.filter(e => e.type === 'click').map(e => e.id)");
    check("a click under the pill reaches the page, not Stop", topClicks.join() === "top" && (await ext("events.filter(e => e.event === 'stop').length")) === 0, topClicks.join());

    // 6. A same-origin iframe: the cursor goes to the frame's button in the top frame's coordinates.
    const inner = await backendId("#inner", "iframe");
    const innerAt = await centreOf(inner);
    await method("overlay.step", { tabId, sessionId: "s1", kind: "click", backendNodeId: inner });
    const atInner = await overlayPart("cursor");
    await click(innerAt);
    await sleep(100);
    check("the cursor reaches a button inside an iframe and the click lands there", Math.abs(atInner.quad[0] - innerAt.x) < 1.5 && (await inPage("log.some(e => e.type === 'frame-click' && e.id === 'inner')")), `${atInner.quad[0]},${atInner.quad[1]} vs ${innerAt.x},${innerAt.y}`);

    // 7. Timing: what a cue adds to a step, over several steps.
    const times = [];
    for (let i = 0; i < 6; i++) {
      const target = i % 2 ? send : top;
      const t = Date.now();
      const r = await method("overlay.step", { tabId, sessionId: "s1", kind: "hover", backendNodeId: target, name: "x" });
      times.push({ total: Date.now() - t, wait: r.waitMs });
    }
    const avg = times.reduce((s, t) => s + t.total, 0) / times.length;
    const worst = Math.max(...times.map((t) => t.total));
    check("a cue adds at most 400 ms to a step", worst <= 400, `avg ${avg.toFixed(0)} ms, worst ${worst} ms, glide ${times.map((t) => t.wait).join("/")} ms, overhead avg ${(times.reduce((s, t) => s + t.total - t.wait, 0) / times.length).toFixed(1)} ms`);

    // 8. Reduced motion: the cursor jumps.
    await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, ps);
    const t = Date.now();
    const jumped = await method("overlay.step", { tabId, sessionId: "s1", kind: "hover", backendNodeId: subject, name: "Chủ đề" });
    const jumpMs = Date.now() - t;
    const there = await overlayPart("cursor");
    const subjectAt = await centreOf(subject);
    check("with reduced motion the cursor jumps", jumped.waitMs === 0 && jumpMs < 120 && Math.abs(there.quad[0] - subjectAt.x) < 1.5, `waitMs ${jumped.waitMs}, cue ${jumpMs} ms`);
    await call("Emulation.setEmulatedMedia", { features: [] }, ps);

    // 9. The frame fades after 8 s without a step and the host leaves the page; the next step brings it back.
    await sleep(9_000);
    check("after 8 s without a step the overlay fades and leaves the page", (await hostCount()) === 0);
    await method("overlay.step", { tabId, sessionId: "s1", kind: "hover", backendNodeId: send, name: "Gửi email này" });
    check("the next step brings it back", (await hostCount()) === 1);

    // 10. The person clicking the page (not the pill) still pauses Claude there, and the overlay goes.
    await sleep(600);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: 300, y: 600, button: "left", clickCount: 1 }, ps);
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: 300, y: 600, button: "left", clickCount: 1 }, ps);
    await sleep(400);
    check("the person's click in the page pauses Claude and removes the overlay", (await ext(`afarTest.state.tab(${tabId})?.paused === true`)) && (await hostCount()) === 0);
    await ext(`afarTest.state.setTab(${tabId}, { ...afarTest.state.tab(${tabId}), paused: false }); true`);

    // 11. Stop on the pill does what the popup's Stop does: every tab let go, the mod told.
    await method("overlay.step", { tabId, sessionId: "s1", kind: "hover", backendNodeId: send, name: "Gửi email này" });
    await sleep(600);
    const stop = await overlayPart("stop");
    const stopAt = { x: (stop.quad[0] + stop.quad[2]) / 2, y: (stop.quad[1] + stop.quad[5]) / 2 };
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: stopAt.x, y: stopAt.y }, ps);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: stopAt.x, y: stopAt.y, button: "left", clickCount: 1 }, ps);
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: stopAt.x, y: stopAt.y, button: "left", clickCount: 1 }, ps);
    await sleep(500);
    const stopped = await ext(`({ stops: events.filter(e => e.event === 'stop').length, attached: afarTest.state.isAttached(${tabId}), paused: afarTest.state.tab(${tabId})?.paused === true })`);
    check("Stop on the pill stops Claude, without pausing the tab", stopped.stops === 1 && !stopped.attached && !stopped.paused && (await hostCount()) === 0, JSON.stringify(stopped));

    // 12. A page whose CSP is default-src 'none' gets the same overlay, and the click lands.
    await method("tabs.navigate", { tabId, url: `${base}/csp` });
    const agree = await backendId("#agree");
    await method("overlay.step", { tabId, sessionId: "s1", kind: "click", backendNodeId: agree });
    await sleep(80);
    const strict = await shoot("4-strict-csp.png");
    const cursorBox = await overlayPart("cursor");
    check("under a strict CSP the overlay is styled (frame drawn, cursor 22 px)", isAccent(pixel(strict, 1, 400)) && Math.round(cursorBox.quad[2] - cursorBox.quad[0]) === 22, String(pixel(strict, 1, 400)));
    await click(await centreOf(agree));
    check("under a strict CSP the click lands", await inPage("document.querySelector('#agree').checked"));
    check("the label names the checkbox from its accessible name", (await overlayPart("chip"))?.text === "Click · I agree", (await overlayPart("chip"))?.text);

    // 13. Detaching (the turn's end) takes it out of the page at once.
    await method("session.end", { sessionId: "s1", keep: [tabId] });
    check("the turn's end removes the overlay", (await hostCount()) === 0);
  } finally {
    await browser.close();
    server.close();
    rmSync(extension, { recursive: true, force: true });
  }
  console.log(`screenshots in ${shots}`);
  if (failures.length) {
    console.log(`${failures.length} failed`);
    process.exit(1);
  }
  console.log("all passed");
}

await main();
