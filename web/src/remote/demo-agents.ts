// The demo's agents scene (`?demo&scene=agents`): one session that launched three
// agents side by side, one of them in the background, which works on after the turn
// ends and then says so in the thread. Its steps arrive on cue (`__afarDemo.step`).
import type { AgentSummary, AgentView, Session, ThreadItem } from "../model/types";
import type { DemoData, DemoScene, SceneHost } from "./demo-scenes";

const MIN = 60_000;
const ID = "s-agents";
const FOLDER = "~/code/shop-api";

type Step = Extract<ThreadItem, { kind: "step" }>;
const step = (id: string, tool: string, title: string, status: Step["status"], at: number, extra: Partial<Step> = {}): Step =>
  ({ kind: "step", id, tool, title, status, at, ...extra });

const PROMPTS = {
  tests: "Run the checkout tests (npm test -- checkout) and report every failure with its file and line. Do not change any code.",
  rounding: "Find every place the order total is rounded. Look in src/cart.ts and the order module, and say which rounding runs twice.",
  docs: "Check docs/api/orders.md against the routes in src/routes/orders.ts. List each endpoint whose fields or status codes differ.",
};

function summary(id: string, stepId: string, description: string, type: string, startedAt: number, extra: Partial<AgentSummary> = {}): AgentSummary {
  return { id, stepId, description, type, status: "running", uses: 0, startedAt, isBackground: false, ...extra };
}

/** Whether the page asked for the scene's background commands (`&bg`). */
const hasBackground = () => typeof location !== "undefined" && new URLSearchParams(location.search).has("bg");

/** A server the session left running and a monitor that ended, with what each printed. */
function backgroundAt(now: number): Pick<DemoData, "background" | "backgroundOutputs"> {
  return {
    background: { [ID]: [
      { id: "bg-serve", label: "Start the API server", kind: "command", status: "running", startedAt: now - 70_000 },
      { id: "bg-watch", label: "Watch the test log for failures", kind: "monitor", status: "done", startedAt: now - 75_000, endedAt: now - 20_000 },
    ] },
    backgroundOutputs: {
      "bg-serve": "> shop-api@2.4.0 dev\n> node --watch src/server.ts\n\n[server] listening on http://localhost:4000\n" +
        "[db] connected to shop_dev (12 tables)\nGET /health 200 3ms\nPOST /orders 201 48ms\nGET /orders/1042 200 9ms\n" +
        "POST /orders 422 6ms  total must be a whole number of cents\nGET /orders/1043 200 7ms\n",
      "bg-watch": "FAIL checkout.test.ts > applies the coupon once\nFAIL checkout.test.ts > rounds the total to the cent\n",
    },
  };
}

/** Each agent as the computer would answer for it, and the list of them, at `now`. */
function agentsAt(now: number) {
  const started = now - 80_000;
  const views: Record<string, AgentView> = {
    "ag-tests": {
      id: "ag-tests", status: "running", description: "Run the checkout tests", type: "general-purpose", model: "claude-sonnet-5",
      prompt: PROMPTS.tests, startedAt: started, cut: [], rev: 4, isFull: false, skipped: 0,
      text: "Two tests fail in totals.test.ts. Checking whether the coupon test fails for the same reason.",
      steps: [
        step("t1", "Bash", "Ran npm test -- checkout", "done", started + 4_000, { detail: "2 failed, 38 passed" }),
        step("t2", "Read", "Read src/order/totals.test.ts", "done", started + 20_000),
        step("t3", "Grep", "Searched applyCoupon", "done", started + 31_000, { detail: "3 files" }),
        step("t4", "Read", "Read src/order/coupon.ts", "running", started + 52_000),
      ],
    },
    "ag-rounding": {
      id: "ag-rounding", status: "running", description: "Find rounding code", type: "Explore", model: "claude-haiku-5",
      prompt: PROMPTS.rounding, startedAt: started + 1_000, cut: [], rev: 6, isFull: false, skipped: 0,
      steps: [
        step("r1", "Grep", "Searched roundCents", "done", started + 6_000, { detail: "4 files" }),
        step("r2", "Read", "Read src/cart.ts", "done", started + 14_000),
        step("r3", "Agent", "Explore: Look in the order module", "running", started + 30_000, { agentId: "ag-order", detail: "Read src/order/tax.ts · 2 tool uses" }),
      ],
    },
    "ag-order": {
      id: "ag-order", status: "running", description: "Look in the order module", type: "Explore", model: "claude-haiku-5",
      prompt: "Read src/order and list each call to roundCents with its line.", startedAt: started + 30_000, cut: [], rev: 2, isFull: false, skipped: 0,
      steps: [
        step("o1", "Glob", "Searched src/order/**/*.ts", "done", started + 33_000, { detail: "9 files" }),
        step("o2", "Read", "Read src/order/tax.ts", "running", started + 41_000),
      ],
    },
    "ag-docs": {
      id: "ag-docs", status: "running", description: "Check the API docs", type: "general-purpose", model: "claude-sonnet-5",
      prompt: PROMPTS.docs, startedAt: started + 2_000, cut: [], rev: 3, isFull: false, skipped: 0,
      steps: [
        step("d1", "Read", "Read docs/api/orders.md", "done", started + 9_000),
        step("d2", "Read", "Read src/routes/orders.ts", "running", started + 25_000),
      ],
    },
  };
  const list: AgentSummary[] = [
    summary("ag-tests", "a-tests", "Run the checkout tests", "general-purpose", started, { uses: 4, line: "Read src/order/coupon.ts · 4 tool uses" }),
    summary("ag-rounding", "a-rounding", "Find rounding code", "Explore", started + 1_000, { uses: 5, line: "Read src/order/tax.ts · 5 tool uses" }),
    summary("ag-docs", "a-docs", "Check the API docs", "general-purpose", started + 2_000,
      { uses: 2, line: "Read src/routes/orders.ts · 2 tool uses", isBackground: true }),
  ];
  return { views, list };
}

function threadAt(now: number): ThreadItem[] {
  const started = now - 80_000;
  return [
    { kind: "user", id: "u1", from: "phone", at: now - 95_000,
      text: "Review checkout before the release: run the tests, find the rounding bug, and check the API docs in the background." },
    { kind: "claude", id: "c1", markdown: "I'll split this across three agents. The docs check runs in the background.", at: now - 90_000 },
    step("a-tests", "Agent", "general-purpose: Run the checkout tests", "running", started, { agentId: "ag-tests", detail: "Read src/order/coupon.ts · 4 tool uses" }),
    step("a-rounding", "Agent", "Explore: Find rounding code", "running", started + 1_000, { agentId: "ag-rounding", detail: "Read src/order/tax.ts · 5 tool uses" }),
    step("a-docs", "Agent", "general-purpose: Check the API docs", "running", started + 2_000, { agentId: "ag-docs", detail: "Read src/routes/orders.ts · 2 tool uses" }),
  ];
}

const REPORTS = {
  tests: "Two failures, both in `src/order/totals.test.ts`:\n\n1. **line 18**: expected `1290`, got `1291`\n2. **line 33**: the coupon total is one cent high\n\nBoth come from rounding each line before summing.",
  rounding: "`roundCents` runs twice: once per line in `src/cart.ts:14`, then again on the total in `src/order/totals.ts:12`.",
  docs: "Two endpoints differ from the docs:\n\n- `POST /orders` returns **201**, the docs say 200\n- `GET /orders/:id` has a `currency` field the docs leave out",
};

/** Both agents in the foreground end, the turn ends, and the docs check works on in the background. */
function foregroundDone(host: SceneHost, views: Record<string, AgentView>) {
  const now = host.now();
  const finish = (id: string, stepId: string, totals: string, report: string) => {
    const view = views[id]!;
    views[id] = { ...view, status: "done", endedAt: now, totals, report, text: undefined, rev: view.rev + 1,
      steps: view.steps.map(s => (s.status === "running" ? { ...s, status: "done", agentId: s.agentId } : s)) };
    host.patch(ID, stepId, { status: "done", detail: totals });
  };
  views["ag-order"] = { ...views["ag-order"]!, status: "done", endedAt: now, report: "Three calls: tax.ts:22, totals.ts:12, refund.ts:40.",
    totals: "4 tool uses · 9.8k tokens · 31s", rev: 3, steps: views["ag-order"]!.steps.map(s => ({ ...s, status: "done" as const })) };
  finish("ag-tests", "a-tests", "7 tool uses · 41.3k tokens · 1m 52s", REPORTS.tests);
  finish("ag-rounding", "a-rounding", "9 tool uses · 28.6k tokens · 1m 40s", REPORTS.rounding);
  host.agentView(views["ag-tests"]!);
  host.agentView(views["ag-rounding"]!);
  host.agentView(views["ag-order"]!);
  host.agents(ID, [
    summary("ag-docs", "a-docs", "Check the API docs", "general-purpose", now - 78_000,
      { uses: 3, line: "Grep status(201) · 3 tool uses", isBackground: true }),
    summary("ag-tests", "a-tests", "Run the checkout tests", "general-purpose", now - 80_000,
      { status: "done", uses: 7, endedAt: now, totals: "7 tool uses · 41.3k tokens · 1m 52s" }),
    summary("ag-rounding", "a-rounding", "Find rounding code", "Explore", now - 79_000,
      { status: "done", uses: 9, endedAt: now, totals: "9 tool uses · 28.6k tokens · 1m 40s" }),
  ]);
  // Its call was answered at once, as the mod sends it; the list of agents says it still works.
  host.patch(ID, "a-docs", { status: "done", detail: "Grep status(201) · 3 tool uses" });
  host.add(ID, { kind: "claude", id: "c2", at: now,
    markdown: "Found it: `roundCents` runs on each line and again on the total, which makes two tests fail by a cent. The docs check is still running in the background." });
  host.session(ID, { state: "idle", activity: "Done", agents: 1 });
}

/** The background agent ends after the turn: its row closes, and a quiet line says so. */
function backgroundDone(host: SceneHost, views: Record<string, AgentView>) {
  const now = host.now();
  const totals = "6 tool uses · 3m 10s";
  const view = views["ag-docs"]!;
  views["ag-docs"] = { ...view, status: "done", startedAt: now - 190_000, endedAt: now, totals, report: REPORTS.docs, rev: view.rev + 2,
    steps: [...view.steps.map(s => ({ ...s, status: "done" as const })),
      step("d3", "Grep", "Searched status(201)", "done", now - 20_000, { detail: "2 files" })] };
  host.agentView(views["ag-docs"]!);
  host.patch(ID, "a-docs", { status: "done", detail: totals });
  host.add(ID, { kind: "note", id: "agent:ag-docs:end", note: "agent", text: "Check the API docs", status: "done", detail: totals,
    agentId: "ag-docs", at: now });
  host.agents(ID, [
    summary("ag-docs", "a-docs", "Check the API docs", "general-purpose", now - 190_000,
      { status: "done", uses: 6, endedAt: now, totals, isBackground: true }),
    summary("ag-tests", "a-tests", "Run the checkout tests", "general-purpose", now - 190_000,
      { status: "done", uses: 7, endedAt: now - 110_000, totals: "7 tool uses · 41.3k tokens · 1m 52s" }),
    summary("ag-rounding", "a-rounding", "Find rounding code", "Explore", now - 189_000,
      { status: "done", uses: 9, endedAt: now - 110_000, totals: "9 tool uses · 28.6k tokens · 1m 40s" }),
  ]);
  host.session(ID, { agents: 0 });
}

/** The heavy case the view is measured under: this many agents at work, each with the most steps a phone keeps. */
const LOAD_AGENTS = 20;
const LOAD_STEPS = 200;
const LOAD_TOOLS = [["Read", "Read src/order/line-"], ["Grep", "Searched total-"], ["Bash", "Ran npm test -- part-"]] as const;

function loadStep(agent: number, n: number, at: number, status: Step["status"] = "done") {
  const [tool, text] = LOAD_TOOLS[n % LOAD_TOOLS.length]!;
  return step(`L${agent}-${n}`, tool, `${text}${n}`, status, at, tool === "Grep" && status === "done" ? { detail: `${(n % 9) + 1} files` } : {});
}

/**
 * Fills the session up to LOAD_AGENTS working agents of LOAD_STEPS steps each (`load`), then streams as the mod
 * does (`tick`): one agent takes a step, its Agent row says so, and every tenth tick the list follows.
 */
function loadCues(host: SceneHost, views: Record<string, AgentView>) {
  const list = () => Object.values(views).filter(view => view.id.startsWith("ag-L")).map((view, i) =>
    summary(view.id, `a-L${i}`, view.description!, "general-purpose", view.startedAt!, { uses: view.steps.length + view.skipped,
      line: `${view.steps.at(-1)!.title} · ${view.steps.length + view.skipped} tool uses` }));
  let ticks = 0;
  return {
    load() {
      const now = host.now();
      for (let i = 0; i < LOAD_AGENTS; i++) {
        const id = `ag-L${i}`;
        views[id] = { id, status: "running", description: `Check part ${i + 1} of the order flow`, type: "general-purpose",
          model: "claude-sonnet-5", prompt: PROMPTS.tests, startedAt: now - 600_000, cut: [], rev: 1, isFull: false, skipped: 0,
          steps: Array.from({ length: LOAD_STEPS }, (_, n) => loadStep(i, n, now - 600_000 + n * 2_000, n === LOAD_STEPS - 1 ? "running" : "done")) };
        host.agentView(views[id]!);
        host.add(ID, step(`a-L${i}`, "Agent", `general-purpose: Check part ${i + 1} of the order flow`, "running", now - 600_000,
          { agentId: id, detail: `Read src/order/line-${LOAD_STEPS - 1} · ${LOAD_STEPS} tool uses` }));
      }
      host.agents(ID, list());
    },
    tick() {
      const i = ticks++ % LOAD_AGENTS;
      const view = views[`ag-L${i}`]!;
      const n = view.steps.length + view.skipped;
      const steps = [...view.steps.slice(1, -1), { ...view.steps.at(-1)!, status: "done" as const }, loadStep(i, n, host.now(), "running")];
      views[view.id] = { ...view, steps, skipped: view.skipped + 1, rev: view.rev + 1 };
      host.agentView(views[view.id]!);
      host.patch(ID, `a-L${i}`, { detail: `${steps.at(-1)!.title} · ${n + 1} tool uses` });
      if (ticks % 10 === 0) host.agents(ID, list());
    },
  };
}

export const agentsScene: DemoScene = (() => {
  let views: Record<string, AgentView> = {};
  let load: ReturnType<typeof loadCues> | undefined;
  return {
    computers: ["DEV-LAPTOP"],
    data(now) {
      const { views: start, list } = agentsAt(now);
      views = start;
      const session: Session = { id: ID, title: "Review checkout before release", folder: FOLDER, surface: "cli", accountId: "default",
        state: "working", activity: "3 agents working", updatedAt: now, agents: 3, model: "claude-opus-5" };
      const other: Session = { id: "s-landing-copy", title: "Landing page copy", folder: "~/code/site", surface: "cli", accountId: "default",
        state: "idle", activity: "Done", updatedAt: now - 40 * MIN, lastReply: "The hero now reads in one line." };
      return {
        sessions: [session, other], threads: { [ID]: threadAt(now), [other.id]: [] }, decisions: [], tasks: {}, projects: [],
        conversations: [], agents: { [ID]: list }, agentViews: start,
        // With `&bg`, two commands it left in the background, which open their output; left out, the scene's checks hold.
        ...(hasBackground() && backgroundAt(now)),
      };
    },
    cues: {
      "foreground-done": host => foregroundDone(host, views),
      "background-done": host => backgroundDone(host, views),
      load: host => (load = loadCues(host, views)).load(),
      tick: () => load?.tick(),
    },
  };
})();
