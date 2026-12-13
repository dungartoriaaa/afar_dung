import assert from "node:assert/strict";

const sessionId = "s-notes";
const allow = { id: "yes", label: "Allow once" };
const deny = { id: "no", label: "Deny and explain", asksForText: true };

async function consecutivePhoneRequests(page, origin) {
  await page.goto(origin + "/s/s-notes?demo&feed&wire");
  await page.waitForFunction(() => !!window.__afarWire && !!window.__afarFeed);
  const dock = page.locator(".dock");
  const apply = message => page.evaluate(message => window.__afarWire.apply(message), { v: 1, sessionId, ...message });
  const ask = id => apply({ type: "decision.request", decisionId: id, kind: "question", text: id,
    questions: [{ header: "Review", question: id, multiSelect: false, options: [{ label: "Ready" }] }],
    choices: [{ choiceId: "answer", label: "Submit answers" }] });

  await ask("First request?");
  await dock.getByRole("radio", { name: "Other" }).tap();
  await dock.getByRole("textbox").fill("First draft");
  await ask("First request?");
  assert.equal(await dock.getByRole("textbox").inputValue(), "First draft", "redelivery preserves the current form");
  await ask("Second request?");
  assert.equal(await dock.locator(".q-text").innerText(), "Second request?");
  assert.equal(await dock.getByRole("textbox").count(), 0);
  assert.ok(await dock.locator(".q-send").isDisabled());

  await apply({ type: "decision.resolved", decisionId: "Second request?", answeredBy: "computer" });
  assert.equal(await dock.locator(".q-text").innerText(), "First request?");
  assert.ok(await dock.locator(".q-send").isDisabled());
  await ask("Third request?");
  for (const prompt of ["Third request?", "First request?"]) {
    assert.equal(await dock.locator(".q-text").innerText(), prompt);
    await dock.getByRole("radio", { name: "Ready" }).tap();
    await dock.locator(".q-send").tap();
  }
  await dock.waitFor({ state: "detached" });
  const replies = await page.evaluate(() => window.__afarFeed.answers);
  assert.deepEqual(replies.map(({ answer }) => answer.decisionId), ["Third request?", "First request?"]);
}

async function decisions(page, origin, phone) {
  await page.goto(origin + "/s/s-notes?demo&feed");
  await page.waitForFunction(() => !!window.__afarFeed);
  const dock = page.locator(".dock");
  const replies = () => page.evaluate(() => window.__afarFeed.answers);
  const expected = [];
  async function ask(kind, fields) {
    const id = fields.id ?? "request-" + kind;
    await page.evaluate(decision => window.__afarFeed.ask(decision), {
      sessionId, id, kind, choices: [allow, deny], ...fields,
    });
    await dock.waitFor();
    assert.equal(await dock.evaluate(el => !!el.closest(".desk-decision")), !phone);
    // The digits pick numbered choices only: no hint for a computer-only question or the profile list.
    const isKeyed = !fields.isComputerOnly && kind !== "chrome-profile";
    if (!phone) assert.equal(await page.locator(".desk-decision-keys").count(), isKeyed ? 1 : 0);
    return id;
  }
  async function answered(decisionId, reply) {
    expected.push({ sessionId, answer: { decisionId, ...reply } });
    await dock.waitFor({ state: "detached" });
    assert.deepEqual(await replies(), expected);
  }

  const lasting = { id: "rule", label: "Always allow pnpm test", isLasting: true };
  const command = await ask("command", { tool: "Bash", command: "pnpm test", cwd: "~/projects/shop", choices: [allow, lasting, deny] });
  await dock.getByText("pnpm test", { exact: true }).waitFor();
  assert.match(await dock.locator(".dock-cwd").innerText(), /~\/projects\/shop/);
  const held = dock.getByRole("button", { name: /Always allow pnpm test/ });
  if (phone) await held.tap();
  else await held.click();
  assert.deepEqual(await replies(), [], "an ordinary click must not create a lasting rule");
  if (phone) {
    await held.click({ delay: 800 });
  } else {
    await page.keyboard.press("2");
    assert.equal(await held.evaluate(el => el === document.activeElement), true);
    await held.press("Enter", { delay: 800 });
  }
  await answered(command, { choiceIds: ["rule"] });
  const once = await ask("command", { id: "run-once", tool: "Bash", command: "pnpm test", cwd: "~/projects/shop" });
  await dock.getByRole("button", { name: /Allow once/ }).click();
  await answered(once, { choiceIds: ["yes"] });

  const edit = await ask("edit", {
    tool: "Edit", file: "~/projects/shop/src/cart.ts",
    diff: { added: 1, removed: 1, isNew: false, truncated: false, lines: [
      { type: "del", line: 1, text: "let count = 0" },
      { type: "add", line: 1, text: "let count = 1" },
    ] },
  });
  assert.equal(await dock.locator(".dock-file").getAttribute("title"), "~/projects/shop/src/cart.ts");
  // A tap on the short name shows the whole path, wrapped, before deciding.
  const path = dock.locator("button.dock-file-path");
  const shown = path.locator("span[aria-hidden]");
  assert.equal((await shown.innerText()).trim(), "…/src/cart.ts");
  if (phone) await path.tap();
  else await path.click();
  assert.equal(await path.getAttribute("aria-expanded"), "true");
  assert.equal((await shown.innerText()).trim(), "~/projects/shop/src/cart.ts");
  const fits = await path.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  assert.ok(fits, "the whole path wraps inside the dock");
  assert.match(await dock.locator(".dl.del").innerText(), /let count = 0/);
  assert.match(await dock.locator(".dl.add").innerText(), /let count = 1/);
  await dock.getByRole("button", { name: /Deny and explain/ }).click();
  const explanation = dock.getByRole("textbox");
  assert.equal(await explanation.evaluate(el => document.activeElement === el), true);
  await explanation.fill("  Keep the existing count.  ");
  await explanation.press("Enter");
  await answered(edit, { choiceIds: ["no"], text: "Keep the existing count." });

  const tool = await ask("tool", { tool: "Read", summary: "Read src/cart.ts" });
  assert.match(await dock.locator(".dock-head").innerText(), /Read/);
  assert.equal(await dock.locator(".dock-command").innerText(), "Read src/cart.ts");
  await dock.getByRole("button", { name: /Allow once/ }).click();
  await answered(tool, { choiceIds: ["yes"] });

  const option = label => ({ id: label, label });
  if (!phone) {
    // The hint's promise on a desktop keyboard: a digit picks that answer, Enter sends it.
    const keyed = await ask("question", { id: "keyed", choices: [{ id: "answer", label: "Submit answers" }], questions: [
      { id: "drink", header: "Drink", text: "Tea or coffee?", multiSelect: false, options: ["Tea", "Coffee"].map(option) },
    ] });
    await dock.locator(".q-text").focus();
    await page.keyboard.press("2");
    const coffee = dock.getByRole("radio", { name: "Coffee" });
    assert.equal(await coffee.getAttribute("aria-checked"), "true");
    assert.equal(await coffee.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Enter");
    await answered(keyed, { choiceIds: ["answer"], answers: [{ labels: ["Coffee"] }] });
  }
  const question = await ask("question", { choices: [{ id: "answer", label: "Submit answers" }], questions: [
    { id: "size", header: "Size", text: "Which size?", multiSelect: false, options: ["Small", "Large"].map(option) },
    { id: "colors", header: "Colors", text: "Which colors?", multiSelect: true, options: ["Red", "Blue"].map(option) },
  ] });
  assert.ok(await dock.locator(".q-send").isDisabled());
  const radios = dock.getByRole("radio");
  const states = () => radios.evaluateAll(items => items.map(el => [el.tabIndex, el.getAttribute("aria-checked"), el === document.activeElement]));
  await radios.first().focus();
  assert.deepEqual(await states(), [[0, "false", true], [-1, "false", false], [-1, "false", false]]);
  await page.keyboard.press("ArrowDown");
  assert.deepEqual(await states(), [[-1, "false", false], [0, "true", true], [-1, "false", false]]);
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await states(), [[-1, "false", false], [-1, "false", false], [0, "true", true]]);
  await page.keyboard.press("ArrowDown");
  assert.equal(await radios.first().getAttribute("aria-checked"), "true");
  assert.deepEqual(await replies(), expected, "Arrow navigation keeps the answer in the form");
  await dock.getByRole("radio", { name: "Large" }).click();
  await dock.getByRole("radio", { name: "Small" }).click();
  assert.equal(await dock.getByRole("radio", { name: "Large" }).getAttribute("aria-checked"), "false");
  await dock.locator(".q-send").click();
  assert.ok(await dock.locator(".q-send").isDisabled());
  const red = dock.getByRole("checkbox", { name: "Red" });
  const blue = dock.getByRole("checkbox", { name: "Blue" });
  await blue.click();
  await blue.click();
  assert.equal(await blue.getAttribute("aria-checked"), "false");
  await red.click();
  await blue.click();
  await dock.getByRole("checkbox", { name: "Other" }).click();
  await dock.getByRole("textbox").fill("  Gold  ");
  await dock.locator(".q-back").click();
  assert.equal(await dock.getByRole("radio", { name: "Small" }).getAttribute("aria-checked"), "true");
  await dock.locator(".q-send").click();
  assert.equal(await dock.getByRole("textbox").inputValue(), "  Gold  ");
  assert.deepEqual(await replies(), expected, "navigating between questions must not send a partial answer");
  await dock.locator(".q-send").click();
  await answered(question, { choiceIds: ["answer"], answers: [{ labels: ["Small"] }, { labels: ["Red", "Blue"], text: "Gold" }] });

  const plan = await ask("plan", { markdown: Array.from({ length: 15 }, (_, i) => (i + 1) + ". Check step " + (i + 1)).join("\n") });
  const more = dock.locator(".plan .diff-more");
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  await more.click();
  assert.equal(await more.getAttribute("aria-expanded"), "true");
  assert.match(await dock.locator(".plan-body").innerText(), /Check step 15/);
  await dock.getByRole("button", { name: /Allow once/ }).click();
  await answered(plan, { choiceIds: ["yes"] });

  const action = await ask("browser", { action: "Submit draft", domain: "shop.example", pageTitle: "Review draft" });
  const details = await dock.innerText();
  assert.match(details, /Submit draft/);
  assert.match(details, /shop\.example/);
  assert.match(details, /Review draft/);
  await dock.getByRole("button", { name: /Allow once/ }).click();
  await answered(action, { choiceIds: ["yes"] });

  await ask("chrome-profile", { profiles: [
    { id: "review", name: "Review", color: "#888", running: true },
    { id: "shop", name: "Shop demo", color: "#369", running: false },
  ] });
  await dock.getByRole("button", { name: /Shop demo/ }).click();
  await dock.waitFor({ state: "detached" });
  if (phone) {
    await page.locator(".composer-chips .pill").click();
    await page.locator(".sheet-row").getByText("Chrome: Shop demo", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
  } else {
    await page.locator(".side-row[aria-current='page'][title='Chrome: Shop demo']").waitFor();
  }
  assert.deepEqual(await replies(), expected, "a profile selection goes through its own action");

  await ask("question", { id: "confirm-on-computer", choices: [], isComputerOnly: true, questions: [
    { id: "confirm", header: "Computer", text: "Confirm on the computer?", multiSelect: false, options: ["Confirm"].map(option) },
  ] });
  await dock.getByRole("note").waitFor();
  assert.equal(await dock.getByRole("button").count(), 0);
  assert.equal(await page.locator(".desk-decision-keys").count(), 0, "no number keys to press for a computer-only question");
  assert.deepEqual(await replies(), expected);

  // The demo uses a native-style site question for a first visit. The chosen reply drives its next transcript row.
  await page.goto(origin + "/s/s-pricing?demo&feed");
  await dock.getByRole("radio", { name: "Not now" }).click();
  await dock.locator(".q-send").click();
  await page.getByText("I won't open example.net.", { exact: false }).waitFor();
  assert.deepEqual(await replies(), [{
    sessionId: "s-pricing", answer: { decisionId: "d-site", choiceIds: ["answer"], answers: [{ labels: ["Not now"] }] },
  }]);

  // decisionView emits browser_navigate as a tool, with browserText's destination and approvals.ts's own choices.
  // Apply the protocol envelope through the live state parser, independently of the modeled browser dock above.
  await page.goto(origin + "/s/s-notes?demo&feed&wire");
  await page.waitForFunction(() => !!window.__afarWire);
  const navigate = {
    v: 1, type: "decision.request", sessionId, decisionId: "visit-store", kind: "tool",
    tool: "mcp__afar__browser_navigate", text: "Go to shop.example/cart", detail: "~/projects/shop", askedAt: Date.now(),
    choices: [{ choiceId: "once", label: "Yes" }, { choiceId: "deny", label: "No, and tell Claude what to do differently", asksForText: true }],
  };
  await page.evaluate(message => window.__afarWire.apply(message), navigate);
  await dock.getByText("Go to shop.example/cart", { exact: true }).waitFor();
  assert.match(await dock.locator(".dock-head").innerText(), /mcp__afar__browser_navigate/);
  const reply = phone ? { choiceIds: ["once"] } : { choiceIds: ["deny"], text: "Stay on the current page." };
  if (phone) {
    await dock.locator(".choice").filter({ hasText: "Yes" }).tap();
  } else {
    await dock.getByRole("button", { name: /No, and tell Claude/ }).click();
    await dock.getByRole("textbox").fill(reply.text);
    await dock.getByRole("textbox").press("Enter");
  }
  await dock.waitFor({ state: "detached" });
  assert.deepEqual(await replies(), [{ sessionId, answer: { decisionId: "visit-store", ...reply } }]);
}

export async function run({ browser, origin, engine }) {
  for (const phone of [true, false]) {
    const ctx = await browser.newContext({
      viewport: phone ? { width: 375, height: 812 } : { width: 1440, height: 900 },
      colorScheme: (engine === "webkit") === phone ? "dark" : "light",
      hasTouch: phone,
    });
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      if (phone) await consecutivePhoneRequests(page, origin);
      await decisions(page, origin, phone);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
}
