import assert from "node:assert/strict";
import { fixtureAgents, fixtureRows } from "./fixtures/busy-session.mjs";

const sizes = [[320, 640], [375, 812], [390, 844], [430, 932], [1440, 900], [1920, 1032]];
const token = "0123456789abcdef".repeat(22);
const command = `node inspect.mjs D:/projects/shop/build/${token}`;
const output = `checksum=${token}`;
const markdown = [
  "## Cách kiểm tra kết quả",
  `Đường dẫn dài, followed by unbroken text: ${token}`,
  `1. Open the build directory.\n2. Inspect this path: \`D:\\projects\\shop\\${token}\`.`,
  `\`\`\`powershell\nGet-ChildItem -LiteralPath D:\\projects\\shop\\${token}\n\`\`\``,
  `| File | Checksum | Size |\n| --- | --- | --- |\n| bundle.js | \`${token}\` | 18 kB |`,
  `https://example.invalid/builds/${token}?detail=all`,
].join("\n\n");

function seed({ rows, agents, command, output, markdown }) {
  const feed = window.__afarFeed;
  for (const sessionId of ["s-notes", "s-checkout", "s-photos"]) {
    for (const row of rows) feed.add(sessionId, { ...row, id: `${sessionId}-${row.id}` });
    for (const agent of agents) {
      const step = rows.find(row => row.agentId === agent.view.id);
      feed.agent(sessionId, agent.view, { ...agent.entry, stepId: `${sessionId}-${step.id}` });
    }
  }
  feed.patch("s-photos", `s-photos-${rows.at(-1).id}`, { status: "done" });
  feed.add("s-photos", { kind: "thinking", id: "build-path", text: command, at: Date.now() });
  feed.session("s-photos", { state: "working", activity: command });
  feed.session("s-notes", { state: "working", activity: command });
  const add = row => feed.add("s-notes", { ...row, at: Date.now() });
  add({ kind: "user", id: "wide-question", text: "Show me the build files.", from: "phone" });
  add({ kind: "thinking", id: "wide-thought", text: "Looking for the output directory." });
  add({ kind: "claude", id: "wide-answer", markdown });
  for (let i = 1; i <= 3; i++) {
    add({ kind: "step", id: `wide-step-${i}`, tool: "Bash", status: "done", title: `Inspect build ${i}`, command, detail: output });
  }
}

// A code block or table may scroll inside its own box. The document and the thread must stay put.
function measure() {
  const vw = document.documentElement.clientWidth;
  const ownScroll = "pre, .md-table, .diff, .changes-viewer, .viewer, .step-output, .composer-chips, .side-list, .chips";
  const spills = [];
  for (const el of document.querySelectorAll("body *")) {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || style.visibility === "hidden") continue;
    const describe = () => `${el.tagName}.${[...el.classList].slice(0, 2).join(".")} ${el.textContent.trim().slice(0, 26)}`;
    if (["auto", "scroll"].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && !el.matches(ownScroll)) {
      spills.push(`${describe()} scrolls ${el.scrollWidth} > ${el.clientWidth}`);
    }
    if (box.right <= vw + 1 && box.left >= -1) continue;
    if (el.closest("[aria-hidden=true], .visually-hidden")) continue;
    let held = false;
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const ps = getComputedStyle(parent);
      if (ps.overflowX !== "visible" && (ps.position === "fixed" || parent.matches(`${ownScroll}, .sheet, [role=dialog]`))) {
        held = true;
        break;
      }
    }
    if (!held) spills.push(`${describe()} at ${Math.round(box.left)}..${Math.round(box.right)} of ${vw}`);
  }
  const list = document.querySelector(".thread-list");
  if (list) list.scrollLeft = 200;
  return {
    pageOverflow: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) - vw,
    listOverflow: list ? list.scrollWidth - list.clientWidth : 0, moved: list?.scrollLeft ?? 0, spills: spills.slice(0, 12),
  };
}

async function checkBounds(page, label) {
  const { pageOverflow, listOverflow, moved, spills } = await page.evaluate(measure);
  assert.ok(pageOverflow <= 0 && listOverflow <= 0 && moved === 0 && spills.length === 0,
    `${label}: page +${pageOverflow}, thread +${listOverflow}, moved ${moved}, ${spills.join(", ")}`);
}

function visualWeight() {
  const style = selector => getComputedStyle(document.querySelector(selector));
  const thought = style('[data-row="wide-thought"] .think-text');
  const answer = style('[data-row="wide-answer"] .prose p');
  const ctx = document.createElement("canvas").getContext("2d");
  const luminance = color => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(value => {
      const s = value / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const bg = luminance(style("body").backgroundColor);
  const contrast = color => {
    const fg = luminance(color);
    return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
  };
  return { thought: contrast(thought.color), answer: contrast(answer.color), smaller: parseFloat(thought.fontSize) < parseFloat(answer.fontSize) };
}

async function checkThread(page, label) {
  const answer = page.locator('[data-row="wide-answer"]');
  for (const selector of ["pre code.language-powershell", "table tbody", 'a[href*="example.invalid"]']) {
    await answer.locator(selector).waitFor({ state: "visible" });
  }
  const weight = await page.evaluate(visualWeight);
  assert.ok(weight.smaller && weight.thought < weight.answer, `${label}: thinking reads quieter than answers ${JSON.stringify(weight)}`);

  // Open the fixture group itself. A passing assertion must see the long command and its output.
  const group = page.locator(".steps").filter({ has: page.locator(".steps-head", { hasText: "Inspect build 3" }) });
  await group.locator(".steps-head").click();
  const step = group.locator(".step").filter({ has: page.locator(".step-head", { hasText: "Inspect build 2" }) });
  await step.locator(".step-head").click();
  assert.ok((await step.locator(".step-command").innerText()).includes(command), label);
  await step.getByText(output, { exact: true }).waitFor({ state: "visible" });
  // No step wrapper, including the command and output, may pan horizontally.
  const wide = await group.evaluate(el => [el, ...el.querySelectorAll(".steps-body, .step, .step-result, .step-body, pre")].flatMap(node => {
    node.scrollLeft = 100;
    // Step buttons extend 6px into the gutter. An overflow-visible wrapper has
    // no horizontal scrolling mechanism; the command and output themselves must wrap.
    return node.scrollLeft || (node.matches("pre") && node.scrollWidth > node.clientWidth + 1)
      ? [`${node.className}: ${node.scrollWidth}/${node.clientWidth}`] : [];
  }));
  assert.deepEqual(wide, [], `${label}: opened steps group`);
  await checkBounds(page, `${label} expanded group`);
  // Also exercise each nested fold/step in both fixture turns.
  for (let depth = 0; depth < 3; depth++) await page.evaluate(() => {
    for (const button of document.querySelectorAll(".fold-head[aria-expanded=false], .steps-head[aria-expanded=false], .step-head[aria-expanded=false]")) button.click();
  });
  await checkBounds(page, `${label} expanded thread`);
}

// On a touch screen, frequent controls take a tap within 44 px even where they draw smaller:
// just outside the round Back button, above the model pill, and beside a reply's copy button.
async function checkTargets(page, label) {
  const misses = await page.evaluate(() => {
    if (!matchMedia("(pointer: coarse)").matches) return null;
    const lands = (el, x, y) => el.contains(document.elementFromPoint(x, y));
    const out = [];
    const back = document.querySelector(".thread-bar .bar-circle");
    if (back) {
      const r = back.getBoundingClientRect();
      if (!lands(back, r.left - 1, r.top + r.height / 2) || !lands(back, r.left + r.width / 2, r.bottom + 1)) out.push("back " + r.width);
    }
    const pill = document.querySelector(".composer-chips .pill");
    if (pill) {
      const r = pill.getBoundingClientRect();
      if (!lands(pill, r.left + r.width / 2, r.top - 15)) out.push("pill " + r.height);
    }
    const copy = [...document.querySelectorAll(".turn-copy")]
      .find(el => { const r = el.getBoundingClientRect(); return r.top > 8 && r.bottom < innerHeight - 8; });
    if (copy) {
      const r = copy.getBoundingClientRect();
      if (!lands(copy, r.left + r.width / 2, r.top - 5)) out.push("copy " + r.height);
    }
    return out;
  });
  if (misses) assert.deepEqual(misses, [], `${label}: 44 px tap targets`);
}

// A larger browser text size (here 24 px for the root, 150 %) scales the app's type, and nothing spills sideways.
async function largeText({ browser, engine, origin }) {
  for (const [width, height] of [[320, 640], [390, 844], [1440, 900]]) {
    const label = `${engine} ${width}x${height} text 150%`;
    const phone = width < 720;
    const context = await browser.newContext({
      viewport: { width, height }, locale: "en", serviceWorkers: "block", reducedMotion: "reduce",
      ...(phone && { deviceScaleFactor: 2, hasTouch: true, isMobile: engine === "chromium" }),
    });
    try {
      const page = await context.newPage();
      await page.goto(`${origin}/?demo&feed`);
      await page.waitForFunction(() => !!window.__afarFeed);
      await page.evaluate(() => { document.documentElement.style.fontSize = "24px"; });
      const now = Date.now();
      await page.evaluate(seed, { rows: fixtureRows(now), agents: fixtureAgents(now), command, output, markdown });
      for (const [path, selector] of [["/", phone ? ".home" : ".desk-start"], ["/s/s-notes", '[data-row="wide-answer"]'],
        ["/s/s-checkout", ".thread .dock"], ["/settings", ".settings"]]) {
        await page.evaluate(p => {
          history.pushState(null, "", `${p}?demo&feed`);
          dispatchEvent(new PopStateEvent("popstate"));
        }, path);
        await page.locator(selector).first().waitFor({ state: "visible" });
        await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
        if (path === "/s/s-notes") {
          const sizes = await page.evaluate(() => ({
            body: parseFloat(getComputedStyle(document.body).fontSize),
            prose: parseFloat(getComputedStyle(document.querySelector('[data-row="wide-answer"] .prose')).fontSize),
            bubble: parseFloat(getComputedStyle(document.querySelector('[data-row="wide-question"] .bubble')).fontSize),
          }));
          assert.deepEqual(sizes, { body: 20.25, prose: 23.25, bubble: 22.5 }, `${label}: type follows the root size`);
        }
        await checkBounds(page, `${label} ${path}`);
      }
    } catch (error) {
      throw new Error(label, { cause: error });
    } finally {
      await context.close();
    }
  }
}

export async function run({ browser, engine, origin }) {
  await largeText({ browser, engine, origin });
  for (const [width, height] of sizes) for (const colorScheme of ["light", "dark"]) for (const locale of ["en", "vi"]) {
    const label = `${engine} ${width}x${height} ${colorScheme} ${locale}`;
    const phone = width < 720;
    const context = await browser.newContext({
      viewport: { width, height }, colorScheme, locale, serviceWorkers: "block", reducedMotion: "reduce",
      ...(phone && { deviceScaleFactor: 2, hasTouch: true, isMobile: engine === "chromium" }),
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/?demo&feed`);
      await page.waitForFunction(() => !!window.__afarFeed);
      const now = Date.now();
      await page.evaluate(seed, { rows: fixtureRows(now), agents: fixtureAgents(now), command, output, markdown });
      assert.equal(await page.locator("html").getAttribute("lang"), locale, label);
      const routes = [["/", phone ? ".home" : ".desk-start"], ["/s/s-notes", '[data-row="wide-answer"]'],
        ["/s/s-checkout", ".thread .dock"], ["/s/s-photos", '[data-row="build-path"]'], ["/settings", ".settings"]];
      for (const [path, selector] of routes) {
        await page.evaluate(p => {
          history.pushState(null, "", `${p}?demo&feed`);
          dispatchEvent(new PopStateEvent("popstate"));
        }, path);
        await page.locator(selector).first().waitFor({ state: "visible" });
        if (!phone && path.startsWith("/s/")) {
          // Each fixture thread has running agents. Its panel mounts separately from the dock
          // and slides 16px into place, even during the single reduced-motion frame.
          const panel = page.locator(".desk-panel");
          await panel.waitFor({ state: "visible" });
          await panel.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)).then(() => undefined));
        }
        await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
        await checkBounds(page, `${label} ${path}`);
        if (path === "/settings") {
          const heading = page.locator(".settings .bar-title b");
          await heading.waitFor({ state: "visible" });
          assert.equal(await heading.innerText(), locale === "vi" ? "Cài đặt" : "Settings", label);
          assert.ok(await heading.evaluate(el => el.getBoundingClientRect().width <= el.parentElement.clientWidth + 1), `${label}: localized heading fits`);
        }
        if (path === "/s/s-notes" && phone) await checkTargets(page, label);
        if (path === "/s/s-notes") await checkThread(page, label);
      }
      if (phone) {
        await page.evaluate(() => {
          history.pushState(null, "", "/?demo&feed");
          dispatchEvent(new PopStateEvent("popstate"));
        });
        await page.locator(".home .hpen").first().click();
        await page.locator(".newthread").waitFor();
      } else {
        await page.locator(".side-new").click();
        await page.locator(".desk-start").waitFor();
      }
      await checkBounds(page, `${label} new session`);
      assert.deepEqual(errors, [], label);
    } catch (error) {
      throw new Error(label, { cause: error });
    } finally {
      await context.close();
    }
  }
}
