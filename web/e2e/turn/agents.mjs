import assert from "node:assert/strict";
import { desktop, phone, withPage } from "./pages.mjs";

const check = (name, condition) => assert.ok(condition, name);
const scene = "/s/s-agents?demo&scene=agents&clean";

async function agents(page, mobile) {
  const label = mobile ? "phone" : "wide";
  await page.locator(".thread-list .step").first().waitFor();
  // A desktop window shows the work as one pill over the composer; a phone pins the agents bar under the header.
  const BAR = mobile ? ".agentsbar" : ".work-pill";
  const bar = page.locator(BAR);
  check(`${label}: the bar says 3 agents work`, (await bar.innerText()).includes("3 agents working"));
  check(`${label}: three Agent rows run in the thread`, (await page.locator(".thread-list .step.running").count()) === 3);
  if (!mobile) {
    // On a desktop window the side panel opens on the agents at work; the bar brings their list there too.
    check("wide: the side panel opens on the Agents tab", (await page.locator(".desk-tab[aria-selected=true]").innerText()).includes("Agents"));
    // The list of agents, then one opened from it.
    await bar.click();
    await page.waitForSelector(".agent-row");
    check("wide: the list holds three working agents", (await page.locator(".agent-row.running").count()) === 3);
    await page.locator(".agent-row", { hasText: "Find rounding code" }).click();
    await page.waitForSelector(".desk-panel .agent-steps .step");
    check("wide: the opened agent shows its steps", (await page.locator(".desk-panel .agent-steps .step").count()) === 3);
    // Its nested agent opens in its place, with a way back.
    await page.locator(".desk-panel .agent-steps .step-head", { hasText: "Look in the order module" }).click();
    await page.waitForSelector(".desk-panel .agent-back");
    check("wide: a nested agent opens with a way back", (await page.locator(".desk-panel .sheet-title b").innerText()).includes("Look in the order module"));
    await page.locator(".desk-panel .agent-back").click();
    await page.waitForFunction(() => document.querySelector(".desk-panel .sheet-title b")?.textContent?.includes("Find rounding code"));
    await page.locator(".desk-panel .row-message-head").click();
    await page.keyboard.press("Escape");
    await page.waitForSelector(".desk-panel", { state: "detached" });
  }
  // The foreground agents end with the turn; the background one works on.
  await page.evaluate(() => window.__afarDemo.step("foreground-done"));
  await page.waitForFunction(sel => document.querySelector(sel)?.textContent?.includes("1 agent working"), BAR);

  const composerIdle = await page.locator(".thread .live-line").count();
  check(`${label}: the session reads idle (no working line)`, composerIdle === 0);
  // It ends after the turn: a quiet line says so, and opens it.
  await page.evaluate(() => window.__afarDemo.step("background-done"));
  await page.waitForSelector(".row-agent");
  const note = await page.locator(".row-agent").innerText();
  check(`${label}: the quiet line names the agent and its totals`, note.includes("Agent “Check the API docs” finished") && note.includes("6 tool uses · 3m 10s"));
  check(`${label}: the bar is gone once none work`, (await page.locator(BAR).count()) === 0);
  await page.locator(".row-agent").click();
  const shown = mobile ? ".agent-sheet" : ".desk-panel";
  await page.waitForSelector(`${shown} .agent-report`);
  check(`${label}: its report shows${!mobile ? " in the side panel" : ""}`, (await page.locator(`${shown} .agent-report`).innerText()).includes("Two endpoints differ"));
  await page.keyboard.press("Escape");
}

async function timeline(page, mobile) {
  const label = mobile ? "phone" : "wide";
  await page.locator(".thread-list").waitFor();
  await page.evaluate(() => {
    const now = Date.now();
    const steps = Array.from({ length: 5 }, (_, i) => ({ kind: "step", id: `x${i}`, tool: "Bash", title: `Run check ${i + 1}`,
      command: `cd /work/app && npm run check -- ${i + 1}`, status: "done", at: now - 60_000 + i * 5_000, seq: i + 2 }));
    window.__afarFeed.agent("s-checkout", { id: "ag-x", status: "done", description: "Run the checks", type: "general-purpose",
      prompt: "Run every check.", startedAt: now - 90_000, endedAt: now, report: "All checks pass.", steps, cut: [], rev: 3, isFull: false, skipped: 0,
      blocks: [{ id: "t", kind: "thinking", text: "Run them in order.", seq: 0 },
        { id: "m", kind: "message", text: "Skip the slow one.", seq: 1, at: now - 70_000, from: "main" }] },
    { id: "ag-x", stepId: "a-x", description: "Run the checks", status: "done", uses: 5, startedAt: now - 90_000, endedAt: now, isBackground: false });
    window.__afarFeed.add("s-checkout", { kind: "step", id: "a-x", tool: "Agent", title: "general-purpose: Run the checks", status: "done",
      at: now - 90_000, agentId: "ag-x" });
  });
  await page.locator(".thread-list .step-head", { hasText: "Run the checks" }).click();
  const shownIn = mobile ? ".agent-sheet" : ".desk-panel";
  await page.waitForSelector(`${shownIn} .agent-timeline`);
  const timeline = page.locator(`${shownIn} .agent-timeline`);
  check(`${label}: an agent reads as a conversation: thinking, the main session's message, its steps folded`,
    (await timeline.locator(".agent-think").count()) === 1 && (await timeline.locator(".agent-msg").innerText()).includes("From the main session") &&
    (await timeline.locator(".agent-fold").innerText()).includes("5 steps"));
  await timeline.locator(".agent-fold .fold-head").click();
  const titles = await timeline.locator(".step-title").allInnerTexts();
  check(`${label}: its Bash steps read by their descriptions`, titles.length === 5 && titles.every(text => text.startsWith("Run check")));
}

export async function run({ browser, origin }) {
  for (const options of [desktop, phone]) {
    const mobile = options === phone;
    await withPage(browser, origin, options, scene, page => agents(page, mobile));
    await withPage(browser, origin, options, "/s/s-checkout?demo&feed&clean", page => timeline(page, mobile));
  }
  await withPage(browser, origin, phone, scene, async page => {
    await page.locator(".thread-list .step").first().waitFor();
    await page.evaluate(() => window.__afarDemo.step("foreground-done"));
    await page.locator(".thread-bar .bar-circle").first().click();
    await page.getByRole("button", { name: /Review checkout before release.*1 agent working/i }).first().waitFor();
  });
}
