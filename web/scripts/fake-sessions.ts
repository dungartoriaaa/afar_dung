// The computer half of a live thread, scripted, so the phone's live client can
// be checked against a real local relay before the mod's mirror (task T10)
// lands. Speaks the same protocol: sealed envelopes, leased sequence blocks,
// session.update, turn.start, turn.delta, step.update, decision.request.
import { open, parseMessage, ReplayGuard, seal, SequenceSource, type Message, type PairKey } from "@afar/protocol";

type Link = { relay: string; room: string; token: string; deviceId: string; pairKey: PairKey };
type Outgoing = Message extends infer M ? (M extends { v: 1 } ? Omit<M, "v"> : never) : never;

const PACE_MS = Number(process.env.FAKE_PACE_MS ?? 120);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const SESSIONS = [
  { sessionId: "s-cart", title: "Fix cart rounding", status: "idle", folder: "~/code/shop-api", surface: "cli" },
  { sessionId: "s-docs", title: "Release notes", status: "idle", folder: "~/code/tools", surface: "desktop" },
];

// What the mod offers a phone (plugin/src/mirror/controls.ts), in miniature.
const COMMANDS = [
  { name: "compact", description: "Free up context by summarizing the conversation so far", source: "builtin" },
  { name: "context", description: "Show current context usage", source: "builtin" },
  { name: "usage", description: "Show session cost, plan usage, and what's contributing to your limits", source: "builtin" },
  { name: "release-check", description: "Run the release checklist for this repository", source: "user" },
];
const MODELS = ["default", "sonnet", "opus", "haiku", "opus[1m]"];
const CONTEXT = [
  "## Context Usage",
  "",
  "**Model:** claude-opus-5-5  ",
  "**Tokens:** 45.3k / 1m (5%)",
  "",
  "| Category | Tokens | Percentage |",
  "|----------|--------|------------|",
  "| System prompt | 3.2k | 0.3% |",
  "| Messages | 4.2k | 0.4% |",
  "| Free space | 921.7k | 92.2% |",
].join("\n");

// The mod's choices (plugin/src/mirror/approvals.ts): nothing that widens permissions.
const DENY = { choiceId: "deny", label: "No, and tell Claude what to do differently", asksForText: true };
const YES = { choiceId: "once", label: "Yes" };
const CART_DIFF = {
  file: "/home/dev/code/shop-api/src/cart.ts",
  added: 3,
  removed: 2,
  lines: [
    { kind: "ctx", text: "export function orderTotal(lines: Line[], coupon?: Coupon) {", line: 12 },
    { kind: "ctx", text: "  let cents = 0;", line: 13 },
    { kind: "del", text: "  for (const line of lines) cents += roundCents(line.price * line.qty);", line: 14 },
    { kind: "add", text: "  for (const line of lines) cents += line.price * line.qty;", line: 14 },
    { kind: "ctx", text: "  if (coupon) cents = applyCoupon(cents, coupon);", line: 15 },
    { kind: "del", text: "  return cents;", line: 16 },
    { kind: "add", text: "  // Round once, after the discount, so lines never lose half a cent each.", line: 16 },
    { kind: "add", text: "  return roundCents(cents);", line: 17 },
    { kind: "ctx", text: "}", line: 18 },
    { kind: "gap", text: "" },
    { kind: "ctx", text: "export function roundCents(value: number) {", line: 40 },
  ],
};
/** What each finished row shows when a phone opens it. */
const STEP_OUTPUT: Record<string, { text?: string; diff?: typeof CART_DIFF; truncated?: boolean }> = {
  grep: { text: ["src/cart.ts:14:  for (const line of lines) cents += roundCents(line.price * line.qty);", "src/cart.ts:40:export function roundCents(value: number) {", "src/order/totals.ts:12:import { roundCents } from '../cart';"].join("\n") },
  read: { text: ["import type { Coupon, Line } from './types';", "", "export function orderTotal(lines: Line[], coupon?: Coupon) {", "  let cents = 0;", "  for (const line of lines) cents += roundCents(line.price * line.qty);", "  if (coupon) cents = applyCoupon(cents, coupon);", "  return cents;", "}"].join("\n"), truncated: true },
  test: {
    text: [
      ...Array.from({ length: 40 }, (_, i) => `  ✓ cart › totals case ${i + 1} (${2 + (i % 5)} ms)`),
      "",
      " Test Files  1 passed (1)",
      "      Tests  12 passed (12)",
      "   Duration  1.84s",
    ].join("\n"),
    truncated: true,
  },
  edit: { diff: CART_DIFF },
  "agent-edit": { diff: CART_DIFF },
};
const PLAN = [
  "## Fix cart rounding",
  "",
  "Totals drift by a cent because each line is rounded before the coupon applies.",
  "",
  "1. Keep amounts in **integer cents** until the end of `orderTotal`.",
  "2. Round once, after `applyCoupon`.",
  "3. Add a test with three lines and a 10% coupon.",
  "4. Run `npm test -- cart`.",
  "",
  "No other files change.",
].join("\n");
const QUESTIONS = [
  { header: "Rounding", question: "How should half cents round?", multiSelect: false, options: [
    { label: "Half up", description: "0.5 becomes 1, as most receipts do" },
    { label: "Half even", description: "Banker's rounding, fewer drifts over many orders" },
  ] },
  { header: "Tests", question: "Which checks should I run after the fix?", multiSelect: true, options: [
    { label: "Unit tests", description: "npm test -- cart" },
    { label: "Lint" },
    { label: "Type check" },
  ] },
];

const REPLY =
  "Found it. `applyCoupon` rounds **each line** before the discount, so three lines can each lose half a cent.\n\n" +
  "Plan:\n1. Keep amounts in integer cents until the end.\n2. Round once in `orderTotal`.\n3. Add a test for the coupon case.";

export async function playSessions(link: Link): Promise<never> {
  let block = 0;
  const sequence = new SequenceSource(async () => block++);
  const guard = new ReplayGuard();
  let pendingDecision: { sessionId: string; decisionId: string; kind: string } | undefined;
  let turn = 0;
  const models = new Map<string, string>();

  async function call(path: string, init: RequestInit = {}) {
    const response = await fetch(`${link.relay}${path}`, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${link.token}`, "x-afar-id": "computer" },
    });
    if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`);
    return response.json() as Promise<unknown>;
  }

  /** Sessions "hidden at the computer": listed nowhere, and nothing of them is sent, as the mod does. */
  const hidden = new Set<string>();
  /** Sessions in a turn, the prompts waiting for it to end, and each session's turn count (a stop ends the one playing). */
  const busy = new Set<string>();
  const waitingPrompts = new Map<string, string[]>();
  const generation = new Map<string, number>();
  /** Rows played per session, sent again as its history. */
  const played = new Map<string, Outgoing[]>();
  /** Photo parts from the phone, and the photos that arrived whole. */
  const photoParts = new Map<string, string[]>();
  const photosWhole = new Set<string>();
  const sessionOf = (m: Outgoing) => ("sessionId" in m ? m.sessionId : "session" in m ? m.session.sessionId : undefined);

  /** What each session's current or last turn changed, as the mod totals it for the list. */
  const turnChanges = new Map<string, { files: Set<string>; added: number; removed: number }>();
  function countChanges(m: Outgoing) {
    if (m.type === "turn.start") turnChanges.set(m.sessionId, { files: new Set(), added: 0, removed: 0 });
    if (m.type !== "step.update" || m.status !== "done") return;
    const total = turnChanges.get(m.sessionId);
    for (const change of [...(m.change ? [m.change] : []), ...(m.edits ?? [])]) {
      if (!total) break;
      total.files.add(change.file);
      total.added += change.added;
      total.removed += change.removed;
    }
  }

  async function send(...all: Outgoing[]) {
    const messages = all.filter(m => !hidden.has(sessionOf(m) ?? "") || (m.type === "session.update" && m.session.status === "hidden"));
    if (!messages.length) return;
    messages.forEach(countChanges);
    for (const m of messages) {
      if (m.type !== "session.update") continue;
      const { sessionId: busyId, status } = m.session;
      if (status === "working" || status === "waiting") busy.add(busyId);
      else if (busy.delete(busyId)) {
        // As Claude Code runs what waited once a turn ends, stopped or not.
        const next = waitingPrompts.get(busyId)?.shift();
        if (next) setTimeout(() => void playTurn(busyId, next, "phone"), 300);
      }
    }
    for (const m of messages) {
      const id = sessionOf(m);
      if (id && (m.type === "turn.start" || m.type === "turn.delta" || m.type === "step.update")) {
        const log = played.get(id) ?? [];
        log.push(m);
        played.set(id, log);
      }
    }
    const envelopes = [];
    for (const message of messages) {
      const envelope = await seal({
        key: link.pairKey, room: link.room, from: "computer", to: link.deviceId, seq: await sequence.next(),
        payload: { v: 1, ...message },
      });
      envelopes.push(message.type === "decision.request" ? { ...envelope, k: "d" } : envelope);
    }
    await call(`/v1/rooms/${link.room}/send`, { method: "POST", body: JSON.stringify(envelopes) });
  }

  /** When the fake 5-hour window resets, for the home screen's meter. */
  const planReset = Date.now() + 3 * 60 * 60_000;
  /** The end of each session's last answer, which the mod's summaries carry for the list. */
  const lastReplies = new Map<string, string>();
  /** Sessions whose last turn stopped on a full plan window: the window and when it resets. */
  const limitStops = new Map<string, { kind: string; resetsAt: number }>();
  const summary = (sessionId: string, status: string) => {
    const lastReply = lastReplies.get(sessionId);
    const total = turnChanges.get(sessionId);
    const changes = total?.files.size ? { files: total.files.size, added: total.added, removed: total.removed } : undefined;
    const limitStop = status === "working" ? undefined : limitStops.get(sessionId);
    if (status === "working") limitStops.delete(sessionId);
    return { ...SESSIONS.find(s => s.sessionId === sessionId)!, status, ...(lastReply && { lastReply }), ...(changes && { changes }), ...(limitStop && { limitStop }) };
  };

  async function stream(sessionId: string, rowId: string, text: string) {
    lastReplies.set(sessionId, text);
    const words = text.split(/(?<= )/);
    for (let i = 0; i < words.length; i += 3) {
      await send({ type: "turn.delta", sessionId, rowId, text: words.slice(i, i + 3).join("") });
      await sleep(PACE_MS);
    }
  }

  /** Each session's task list, sent whole after every change, as the mod does. */
  type Task = { taskId: string; text: string; status: "pending" | "in_progress" | "completed" };
  const taskLists = new Map<string, Task[]>();
  async function setTasks(sessionId: string, statuses: Task["status"][]) {
    const names = ["Find where rounding happens", "Round once in orderTotal", "Run the cart tests"];
    const tasks = names.map((text, i) => ({ taskId: String(i + 1), text, status: statuses[i] ?? "pending" }));
    taskLists.set(sessionId, tasks);
    await send({ type: "tasks.update", sessionId, tasks });
  }

  async function playTurn(sessionId: string, prompt: string, from: "phone" | "computer") {
    const turnId = `t${++turn}`;
    const playing = (generation.get(sessionId) ?? 0) + 1;
    generation.set(sessionId, playing);
    const alive = () => generation.get(sessionId) === playing;
    await send({ type: "session.update", session: summary(sessionId, "working") }, { type: "turn.start", sessionId, turnId, text: prompt, from });
    // A short thought first, as models with readable thinking stream it.
    await send({ type: "turn.delta", sessionId, rowId: `${turnId}:think`, kind: "thinking", text: "The cent is lost somewhere between line totals and the coupon. " });
    await sleep(1200); if (!alive()) return;
    await send({ type: "turn.delta", sessionId, rowId: `${turnId}:think`, kind: "thinking", text: "Check where rounding happens first." });
    await sleep(900); if (!alive()) return;
    if (!alive()) return; await stream(sessionId, `${turnId}:0`, "Rounding probably happens per line before the discount. Checking cart.ts.");
    await send({ type: "step.update", sessionId, stepId: `${turnId}:grep`, status: "running", tool: "Grep", text: "Searching “roundCents” in src" });
    await sleep(600); if (!alive()) return;
    await send({ type: "step.update", sessionId, stepId: `${turnId}:grep`, status: "done", tool: "Grep", text: "Searched “roundCents” in src", detail: "3 matches" });
    await send({ type: "step.update", sessionId, stepId: `${turnId}:read`, status: "done", tool: "Read", text: "Read src/cart.ts" });
    await setTasks(sessionId, ["completed", "in_progress", "pending"]);
    if (/\bagent\b/i.test(prompt)) {
      // An Agent row that reports what its subagent is doing, then its totals.
      const agent = { type: "step.update" as const, sessionId, stepId: `${turnId}:agent`, tool: "Agent", text: "Explore: Find every rounding call" };
      await send({ ...agent, status: "running" });
      const doing = ["Search “round” in src", "Read src/cart.ts", "Read src/order/totals.ts", "Search “toFixed” in src"];
      for (const [i, step] of doing.entries()) {
        await sleep(700); if (!alive()) return;
        await send({ ...agent, status: "running", detail: i ? `${step} · ${i + 1} tool uses` : step });
      }
      // Its edit rides on its row, for the turn's Changes card.
      const edits = [{ stepId: `${turnId}:agent-edit`, file: CART_DIFF.file, added: 3, removed: 2 }];
      await sleep(700); if (!alive()) return;
      await send({ ...agent, status: "running", detail: "Edit src/cart.ts · 5 tool uses", edits });
      await sleep(700); if (!alive()) return;
      await send({ ...agent, status: "done", detail: "5 tool uses · 12.4k tokens · 4s", edits });
    }
    if (!alive()) return; await stream(sessionId, `${turnId}:1`, REPLY);
    // A word in the prompt picks the decision: edit, plan, ask, or a command otherwise.
    const kind = /\bedit\b/i.test(prompt) ? "edit" : /\bplan\b/i.test(prompt) ? "plan" : /\bask\b/i.test(prompt) ? "question" : "command";
    pendingDecision = { sessionId, decisionId: `${turnId}:${kind}`, kind };
    const { kind: _kind, ...ids } = pendingDecision;
    const detail = "~/code/shop-api";
    const request =
      kind === "edit"
        ? { kind, tool: "Edit", text: CART_DIFF.file, detail, diff: CART_DIFF, choices: [YES, DENY] }
        : kind === "plan"
          ? { kind, tool: "ExitPlanMode", text: PLAN, detail, choices: [{ choiceId: "accept-edits", label: "Yes, auto-accept edits" }, { choiceId: "once", label: "Yes, manually approve edits" }, { ...DENY, label: "No, keep planning" }] }
          : kind === "question"
            ? { kind, tool: "AskUserQuestion", text: QUESTIONS[0]!.question, detail, questions: QUESTIONS, choices: [{ choiceId: "answer", label: "Submit answers" }, DENY] }
            : { kind, tool: "Bash", text: "npm test -- cart", detail, choices: [YES, { choiceId: "always", label: "Yes, and don't ask again for npm test commands in ~/code/shop-api", isLasting: true }, DENY] };
    await send({ type: "session.update", session: summary(sessionId, "waiting") }, { type: "decision.request", ...ids, ...request });
  }

  async function finishTurn(sessionId: string, decisionId: string, allowed: boolean, said?: string) {
    const turnId = decisionId.split(":")[0];
    await send({ type: "decision.resolved", sessionId, decisionId, answeredBy: "phone" }, { type: "session.update", session: summary(sessionId, "working") });
    if (said) {
      if (allowed && decisionId.endsWith(":edit")) {
        await send({ type: "step.update", sessionId, stepId: `${turnId}:edit`, status: "done", tool: "Edit", text: "Edited src/cart.ts", detail: "+3 −2",
          change: { file: CART_DIFF.file, added: 3, removed: 2 } });
      }
      await stream(sessionId, `${turnId}:2`, said);
    } else if (allowed) {
      await setTasks(sessionId, ["completed", "completed", "in_progress"]);
      await send({ type: "step.update", sessionId, stepId: `${turnId}:test`, status: "running", tool: "Bash", text: "Running npm test -- cart" });
      await sleep(1200);
      await send({ type: "step.update", sessionId, stepId: `${turnId}:test`, status: "done", tool: "Bash", text: "Ran npm test -- cart", detail: "12 passed" });
      await setTasks(sessionId, ["completed", "completed", "completed"]);
      await stream(sessionId, `${turnId}:2`, "All 12 cart tests pass, including the new coupon case.");
    } else {
      await stream(sessionId, `${turnId}:2`, "Understood, I won't run the tests.");
    }
    await send({ type: "session.update", session: summary(sessionId, "idle") });
  }

  async function handle(message: Message) {
    console.log(`← ${message.type}${"sessionId" in message ? ` ${message.sessionId}` : ""}`);
    switch (message.type) {
      case "ping":
        await send({ type: "session.list", sessions: SESSIONS.filter(s => !hidden.has(s.sessionId))
          .map(s => summary(s.sessionId, pendingDecision?.sessionId === s.sessionId ? "waiting" : s.status)) },
        { type: "plan.usage", limits: [{ kind: "five_hour", percentUsed: 41, resetsAt: planReset }, { kind: "seven_day", percentUsed: 23 }] });
        break;
      case "media.chunk": {
        // Kept like the mod keeps them, to name each whole photo in the prompt.
        const parts = photoParts.get(message.mediaId) ?? [];
        parts[message.index] = message.data;
        photoParts.set(message.mediaId, parts);
        if (parts.filter(Boolean).length === message.total) photosWhole.add(message.mediaId);
        break;
      }
      case "prompt.send": {
        const missing = message.mediaIds?.some(id => !photosWhole.has(id));
        if (missing) {
          await send({ type: "prompt.failed", sessionId: message.sessionId, promptId: message.promptId, reason: "photo-missing" });
          break;
        }
        if (message.mediaIds?.length) {
          const lines = message.mediaIds.map(id => `[Photo from my phone: /tmp/afar/${id}.jpg]`).join("\n");
          message = { ...message, text: [message.text.trim(), lines].filter(Boolean).join("\n\n") };
        }
      }
        await send({ type: "prompt.queued", sessionId: message.sessionId, promptId: message.promptId, position: 0 });
        if (busy.has(message.sessionId)) {
          waitingPrompts.set(message.sessionId, [...(waitingPrompts.get(message.sessionId) ?? []), message.text]);
          break;
        }
        // A turn that dies on a full 5-hour window, which resets 20 seconds later.
        if (/^limit$/i.test(message.text.trim())) {
          const { sessionId } = message;
          const turnId = `t${++turn}`;
          await send({ type: "session.update", session: summary(sessionId, "working") }, { type: "turn.start", sessionId, turnId, text: message.text, from: "phone" });
          await sleep(800);
          limitStops.set(sessionId, { kind: "five_hour", resetsAt: Date.now() + 20_000 });
          await send({ type: "session.update", session: summary(sessionId, "idle") });
          break;
        }
        // Stands in for someone typing /afar hide at the computer, then /afar show a little later.
        if (/^hide$/i.test(message.text.trim())) {
          const { sessionId } = message;
          await sleep(600);
          hidden.add(sessionId);
          await send({ type: "session.update", session: { ...summary(sessionId, "idle"), status: "hidden" } });
          setTimeout(() => {
            hidden.delete(sessionId);
            void send({ type: "session.update", session: summary(sessionId, "idle") });
          }, 5000);
          break;
        }
        void playTurn(message.sessionId, message.text, "phone");
        break;
      case "decision.answer": {
        if (pendingDecision?.decisionId !== message.decisionId) break;
        const { kind } = pendingDecision;
        pendingDecision = undefined;
        const allowed = !message.choiceIds.includes("deny");
        const picked = message.answers?.map((a, i) => `${QUESTIONS[i]?.header}: ${[...a.labels, ...(a.text ? [a.text] : [])].join(", ")}`);
        const said =
          !allowed && message.text ? `Understood: ${message.text}`
          : kind === "question" && picked ? `Thanks. ${picked.join("; ")}.`
          : kind === "plan" && allowed ? "Starting on step 1. I'll ask before each edit."
          : kind === "edit" && allowed ? "Edited src/cart.ts."
          : undefined;
        void finishTurn(message.sessionId, message.decisionId, allowed, said);
        break;
      }
      case "turn.stop":
        generation.set(message.sessionId, (generation.get(message.sessionId) ?? 0) + 1);
        if (pendingDecision?.sessionId === message.sessionId) pendingDecision = undefined;
        await send({ type: "session.update", session: summary(message.sessionId, "idle") });
        break;
      case "history.get": {
        // What was played, as the transcript's newest page; "Load earlier" (a longer page) adds older turns.
        const { sessionId } = message;
        const depth = message.last ?? 50;
        const older = depth > 50 ? Array.from({ length: 30 }, (_, i) => [
          { type: "turn.start" as const, sessionId, turnId: `old${i}`, text: `Earlier question ${i + 1}`, from: "computer" as const },
          { type: "turn.delta" as const, sessionId, rowId: `old${i}:0`, text: `Earlier answer ${i + 1}: the totals were checked line by line.` },
        ]).flat() : [];
        // Sent again, not played again: the log stays as it was.
        const log = [...(played.get(sessionId) ?? [])];
        await send({ type: "history.start", sessionId, ...(depth <= 50 && { hasMore: true }) });
        await send(...older, ...log);
        played.set(sessionId, log);
        await send({ type: "tasks.update", sessionId, tasks: taskLists.get(sessionId) ?? [] });
        await send({ type: "session.update", session: summary(sessionId, "idle") });
        break;
      }
      case "commands.get":
        await send({ type: "commands.list", sessionId: message.sessionId, commands: COMMANDS });
        break;
      case "command.run": {
        const { sessionId, name, promptId } = message;
        if (!COMMANDS.some(c => c.name === name)) {
          if (promptId) await send({ type: "prompt.failed", sessionId, promptId, reason: "refused" });
          break;
        }
        const rowId = `cmd:${promptId ?? crypto.randomUUID()}`;
        await sleep(400);
        if (name === "context") {
          await send(
            { type: "turn.start", sessionId, turnId: rowId, text: "/context", from: "phone" },
            { type: "turn.delta", sessionId, rowId: `${rowId}:out`, text: CONTEXT },
          );
        }
        await send({ type: "session.update", session: summary(sessionId, "idle") });
        break;
      }
      case "step.get": {
        const { sessionId, stepId } = message;
        await sleep(300);
        await send({ type: "step.detail", sessionId, stepId, ...STEP_OUTPUT[stepId.split(":").pop() ?? ""] });
        break;
      }
      case "config.get":
      case "config.set": {
        const { sessionId } = message;
        if (message.type === "config.set" && message.key === "model" && MODELS.includes(String(message.value))) {
          models.set(sessionId, String(message.value));
        }
        await send({
          type: "config.state",
          sessionId,
          rows: [
            { key: "model", label: "Model", kind: "choice", value: models.get(sessionId) ?? "opus", options: MODELS },
            { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", options: ["default"] },
          ],
          usage: {
            contextTokens: 46_000, contextWindow: 200_000, contextPercent: 23,
            limits: [{ kind: "five_hour", percentUsed: 12, resetsAt: Date.now() + 3 * 3_600_000 }, { kind: "seven_day", percentUsed: 44 }],
          },
        });
        break;
      }
    }
  }

  await send(...SESSIONS.map(session => ({ type: "session.update" as const, session })));
  void playTurn("s-cart", "Totals are off by a cent when a coupon applies. Find out why and fix it.", "computer");

  let after = 0;
  for (;;) {
    const page = (await call(`/v1/rooms/${link.room}/poll?after=${after}&wait=0`)) as {
      messages: { rseq: number; envelope?: Parameters<typeof open>[0]["envelope"] }[];
    };
    for (const item of page.messages) {
      after = Math.max(after, item.rseq);
      if (!item.envelope) continue;
      try {
        const payload = await open({ key: link.pairKey, envelope: item.envelope, expectedFrom: link.deviceId, self: "computer" });
        if (!guard.accept(item.envelope.seq)) continue;
        const parsed = parseMessage(payload);
        if (parsed.ok) await handle(parsed.message);
      } catch (error) {
        console.log(`dropped an envelope: ${String(error)}`);
      }
    }
    if (page.messages.length) await call(`/v1/rooms/${link.room}/send`, { method: "POST", body: JSON.stringify({ t: "ack", rseq: after }) });
    await sleep(1000);
  }
}
