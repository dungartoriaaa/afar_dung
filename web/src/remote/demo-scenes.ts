// Named demo scenes for the README's clips: `?demo&scene=<name>`
// picks a computer, its sessions and threads, and a script whose steps arrive on cue
// (`__afarDemo.step(name)`), so the recorder sets the pace and a re-record is identical.
import type {
  AgentSummary,
  AgentView,
  BackgroundTask,
  Choice,
  Conversation,
  Decision,
  DecisionAnswer,
  ImageRef,
  Project,
  Session,
  TaskEntry,
  ThreadItem,
} from "../model/types";

import { agentsScene } from "./demo-agents";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** The data a demo computer starts with. */
export interface DemoData {
  sessions: Session[];
  threads: Record<string, ThreadItem[]>;
  decisions: Decision[];
  tasks: Record<string, TaskEntry[]>;
  projects: Project[];
  /** Every conversation on the computer, newest first: the live sessions' own and closed ones. */
  conversations: Conversation[];
  /** Each session's subagents, and each agent as opened, by its id. */
  agents?: Record<string, AgentSummary[]>;
  agentViews?: Record<string, AgentView>;
  /** Each session's background commands, and what each printed, by task id. */
  background?: Record<string, BackgroundTask[]>;
  backgroundOutputs?: Record<string, string>;
}

/** What a scene's script may do to the demo computer. */
export interface SceneHost {
  /** A row arrives; `terminal` is what the computer's terminal prints under it (the phone never gets a command's output). */
  add(sessionId: string, item: ThreadItem, terminal?: string): void;
  patch(sessionId: string, itemId: string, patch: Partial<ThreadItem>, terminal?: string): void;
  /** Claude's words arrive a few at a time into a new row. */
  stream(sessionId: string, itemId: string, text: string, onDone?: () => void): void;
  session(sessionId: string, patch: Partial<Session>): void;
  ask(decision: Decision): void;
  tasks(sessionId: string, tasks: TaskEntry[]): void;
  agents(sessionId: string, agents: AgentSummary[]): void;
  agentView(agent: AgentView): void;
  now(): number;
}

export interface DemoScene {
  computers: readonly [string, ...string[]];
  data(now: number): DemoData;
  cues: Record<string, (host: SceneHost) => void>;
  /** A decision answered, on the phone or (`resolveElsewhere`) at the computer. */
  answer?(host: SceneHost, sessionId: string, answer: DecisionAnswer): void;
  /** A session started or resumed from the phone, with its first prompt. */
  firstPrompt?(host: SceneHost, sessionId: string): void;
}

/** The phone's choices are Claude Code's own, with the request's suggestion as the computer words it (plugin/src/views/standing.ts). */
const YES: Choice = { id: "yes", label: "Yes" };
const NO: Choice = { id: "no", label: "No, and tell Claude what to do differently", asksForText: true };
const COMMAND_CHOICES = [YES, { id: "always", label: "Yes, and don't ask again for npm run migrate:dev commands in ~/code/shop-api", isLasting: true }, NO];
const EDIT_CHOICES = [YES, { id: "always", label: "Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session" }, NO];

const MIGRATE = "npm run migrate:dev -- --step 0042";
const HOME = "/home/dev/code";

const place = (name: string, usedAt: number): Project => ({ path: `${HOME}/${name}`, folder: `~/code/${name}`, name, usedAt, isTrusted: true });

/** Conversations from `[sessionId, title, project, age]`, newest first; ids starting with `s-` are live sessions. */
function conversations(now: number, rows: readonly (readonly [string, string, string, number])[]): Conversation[] {
  return rows.map(([sessionId, title, name, ago]): Conversation => ({
    sessionId, title, folder: `~/code/${name}`, path: `${HOME}/${name}`, usedAt: now - ago, isTrusted: true,
    ...(sessionId.startsWith("s-") && { isOpen: true }),
  }));
}

const session = (id: string, title: string, project: string, state: Session["state"], activity: string, updatedAt: number): Session => ({
  id, title, folder: `~/code/${project}`, surface: "cli", accountId: "work", state, activity, updatedAt,
  model: "Opus 5.5", permissionMode: "default",
});

const user = (id: string, text: string, at: number): ThreadItem => ({ kind: "user", id, text, at, from: "computer" });
const said = (id: string, markdown: string, at: number): ThreadItem => ({ kind: "claude", id, markdown, at });
/** A finished edit, worded as the mod words it (plugin/src/views/tool.ts): "Edited" or "Wrote", the counts as its detail. */
function edit(id: string, tool: "Edit" | "Write", project: string, file: string, added: number, removed: number, at: number): ThreadItem {
  return {
    kind: "step", id, tool, title: `${tool === "Edit" ? "Edited" : "Wrote"} ${file}`, status: "done", detail: `+${added} −${removed}`, at,
    change: { file: `${HOME}/${project}/${file}`, added, removed },
  };
}
/** A command row: "Run" while it runs, "Ran" once done, with no output (the mod sends none for Bash). */
const run = (id: string, command: string, at: number): ThreadItem => ({ kind: "step", id, tool: "Bash", title: `Run ${command}`, status: "running", at });
const ran = (command: string): Partial<ThreadItem> => ({ status: "done", title: `Ran ${command}` });

function migrateDecision(sessionId: string, at: number): Decision {
  return { kind: "command", id: "d-migrate", sessionId, tool: "Bash", command: MIGRATE, cwd: "~/code/shop-api", choices: COMMAND_CHOICES, askedAt: at };
}

/** A: on build-01, a long job keeps going after the person leaves: tests, a migration to allow, the finished reply. */
const leaveOnTime: DemoScene = {
  computers: ["build-01"],
  data(now) {
    const id = "s-cents";
    return {
      sessions: [session(id, "Move order totals to cents", "shop-api", "working", "Working", now - 20_000)],
      threads: {
        [id]: [
          user("u1", "Move order totals to integer cents and migrate the stored ones.", now - 6 * MIN),
          { kind: "step", id: "st1", tool: "Read", title: "Read src/cart.ts", status: "done", at: now - 5 * MIN },
          said("c1", "Totals are floats today, so a coupon can lose a cent. I'll keep integer cents, round once in `orderTotal`, then migrate the stored totals.", now - 5 * MIN),
          edit("st2", "Edit", "shop-api", "src/cart.ts", 6, 4, now - 3 * MIN),
          edit("st3", "Write", "shop-api", "migrations/0042_cents.sql", 3, 0, now - MIN),
        ],
      },
      decisions: [],
      tasks: {
        [id]: [
          { id: "a", text: "Keep cents as integers in cart.ts", status: "completed" },
          { id: "b", text: "Round once in orderTotal", status: "completed" },
          { id: "c", text: "Add a migration for stored totals", status: "in_progress" },
          { id: "d", text: "Run the test suite", status: "pending" },
        ],
      },
      projects: [place("shop-api", now - 20_000), place("site", now - 3 * HOUR)],
      conversations: conversations(now, [
        [id, "Move order totals to cents", "shop-api", 20_000],
        ["c-footer", "Fix the broken footer links", "site", 3 * HOUR],
        ["c-orders", "Paginate the orders endpoint", "shop-api", DAY],
        ["c-hero", "Compress the hero images", "site", 2 * DAY],
        ["c-limits", "Add rate limits to the API", "shop-api", 3 * DAY],
        ["c-dark", "Dark mode for the docs", "site", 5 * DAY],
      ]),
    };
  },
  cues: {
    tests: host => host.add("s-cents", run("st4", "npm test", host.now())),
    "tests-done": host => {
      host.patch("s-cents", "st4", ran("npm test"), "212 passed");
      host.add("s-cents", said("c2", "", host.now()));
      host.stream("s-cents", "c2", "Tests pass. Next, the migration for stored totals.");
    },
    ask: host => {
      host.session("s-cents", { state: "waiting", activity: "Run npm run migrate:dev?" });
      host.ask(migrateDecision("s-cents", host.now()));
    },
    migrated: host => host.patch("s-cents", "st5", ran(MIGRATE), "1 migration applied"),
    done: host => {
      const at = host.now();
      host.add("s-cents", edit("st6", "Edit", "shop-api", "src/order/totals.test.ts", 22, 3, at - 2 * MIN));
      host.add("s-cents", said("c3", "Done. Totals round once now, and a test covers the coupon case.", at));
      host.tasks("s-cents", ["Keep cents as integers in cart.ts", "Round once in orderTotal", "Add a migration for stored totals", "Run the test suite"]
        .map((text, i) => ({ id: String(i), text, status: "completed" })));
      host.session("s-cents", { state: "idle", activity: "Done", changes: { files: 3, added: 31, removed: 7 } });
    },
  },
  answer(host, sessionId, answer) {
    if (answer.decisionId === "d-migrate" && answer.choiceIds[0] === "yes") host.add(sessionId, run("st5", MIGRATE, host.now()));
  },
};

/** C: the checkout session's decisions, the second one answered at the computer's keyboard. */
const approve: DemoScene = {
  computers: ["DEV-LAPTOP"],
  data(now) {
    const id = "s-checkout";
    return {
      sessions: [session(id, "Fix checkout rounding", "shop-api", "waiting", "Run npm run migrate:dev?", now - MIN)],
      threads: {
        [id]: [
          user("u1", "Totals are off by a cent when a coupon applies. Find out why and fix it.", now - 9 * MIN),
          { kind: "step", id: "st1", tool: "Grep", title: "Searched “roundCents” in src", status: "done", detail: "2 files", at: now - 8 * MIN },
          { kind: "step", id: "st2", tool: "Read", title: "Read src/cart.ts", status: "done", at: now - 8 * MIN },
          said("c1", "Found it. `applyCoupon` rounds **each line** before the discount, so three lines can each lose half a cent. I'll keep integer cents, round once in `orderTotal`, and migrate the stored totals.", now - 7 * MIN),
          edit("st3", "Edit", "shop-api", "src/cart.ts", 6, 4, now - 5 * MIN),
          edit("st4", "Write", "shop-api", "migrations/0042_cents.sql", 3, 0, now - 2 * MIN),
        ],
      },
      decisions: [migrateDecision(id, now - MIN)],
      tasks: {},
      projects: [place("shop-api", now - MIN)],
      conversations: conversations(now, [[id, "Fix checkout rounding", "shop-api", MIN]]),
    };
  },
  cues: {
    migrated: host => {
      host.patch("s-checkout", "st5", ran(MIGRATE), "1 migration applied");
      host.add("s-checkout", said("c2", "", host.now()));
      host.stream("s-checkout", "c2", "Migration applied. Next, a test for the coupon case.");
    },
    "ask-test": host => {
      host.session("s-checkout", { state: "waiting", activity: "Write src/order/totals.test.ts?" });
      host.ask(testDecision(host.now()));
    },
    done: host => {
      host.add("s-checkout", said("c3", "", host.now()));
      host.stream("s-checkout", "c3", "Done. Totals round once now, and the new test covers the coupon case.", () =>
        host.session("s-checkout", { state: "idle", activity: "Done" }));
    },
  },
  answer(host, sessionId, answer) {
    if (answer.choiceIds[0] !== "yes") return;
    if (answer.decisionId === "d-migrate") host.add(sessionId, run("st5", MIGRATE, host.now()));
    if (answer.decisionId === "d-test") host.add(sessionId, edit("st6", "Write", "shop-api", "src/order/totals.test.ts", 7, 0, host.now()));
  },
};

function testDecision(at: number): Decision {
  const lines = [
    "import { orderTotal } from './totals'",
    "",
    "test('a coupon keeps every cent', () => {",
    "  const cents = [333, 333, 334]",
    "  const total = orderTotal(cents, 0.1)",
    "  expect(total).toBe(900)",
    "})",
  ];
  return {
    kind: "edit", id: "d-test", sessionId: "s-checkout", tool: "Write", file: `${HOME}/shop-api/src/order/totals.test.ts`, askedAt: at,
    diff: { added: lines.length, removed: 0, isNew: true, truncated: false, lines: lines.map((text, i) => ({ type: "add", line: i + 1, text })) },
    choices: EDIT_CHOICES,
  };
}

const allowSiteChoices = ["Allow for this session", "Always allow example.net"];

export const allowsDemoSite = (label: string | undefined) => label !== undefined && allowSiteChoices.includes(label);

/** The first visit to a new site, as Afar asks it on the computer and on the phone. */
export function siteDecision(sessionId: string, at: number, profile: string): Decision {
  return {
    kind: "question", id: "d-site", sessionId, askedAt: at,
    questions: [{
      id: "0", header: "Site", text: `Claude wants to open pay.example.net in ${profile}. Allow example.net?`, multiSelect: false,
      options: [...allowSiteChoices, "Not now"].map(label => ({ id: label, label })),
    }],
    choices: [{ id: "answer", label: "Submit answers" }],
  };
}

/** D: every session on DEV-LAPTOP, grouped by project; a new one started with the pen; an old one found and resumed. */
let lastStarted: string | undefined;
const home: DemoScene = {
  computers: ["DEV-LAPTOP"],
  data(now) {
    return {
      sessions: [
        session("s-orders", "Paginate the orders endpoint", "shop", "working", "Editing src/routes/orders.ts", now - 30_000),
        { ...session("s-pricing", "Check the pricing page", "site", "waiting", "Allow example.net?", now - 2 * MIN), permissionMode: "acceptEdits" },
        session("s-notes", "Release notes 0.4", "tools", "idle", "Done", now - 12 * MIN),
      ],
      threads: {
        "s-orders": [
          user("u1", "Paginate GET /orders with a cursor, 50 a page.", now - 4 * MIN),
          { kind: "step", id: "st1", tool: "Read", title: "Read src/routes/orders.ts", status: "done", at: now - 3 * MIN },
          { kind: "step", id: "st2", tool: "Edit", title: "Edit src/routes/orders.ts", status: "running", at: now - 30_000 },
        ],
        "s-pricing": [
          user("u1", "Open our pricing page and check the yearly toggle shows the right prices.", now - 5 * MIN),
          { kind: "step", id: "st1", tool: "mcp__afar__browser_open", title: "Opened example.com/pricing", status: "done", at: now - 4 * MIN },
          said("c1", "Yearly shows **$120** and **$290**. **Get Pro** goes to checkout on another site.", now - 3 * MIN),
        ],
        "s-notes": [
          user("u1", "Draft release notes for 0.4 from the merged PRs.", now - 20 * MIN),
          edit("st1", "Edit", "tools", "CHANGELOG.md", 5, 1, now - 13 * MIN),
          said("c1", "Drafted `CHANGELOG.md` with **9 changes** under Added, Fixed and Changed.", now - 12 * MIN),
        ],
      },
      decisions: [siteDecision("s-pricing", now - 2 * MIN, "Work")],
      tasks: {},
      projects: [place("shop", now - 30_000), place("site", now - 2 * MIN), place("tools", now - 12 * MIN), place("garden", now - 26 * HOUR)],
      conversations: conversations(now, [
        ["s-orders", "Paginate the orders endpoint", "shop", 30_000],
        ["s-pricing", "Check the pricing page", "site", 2 * MIN],
        ["s-notes", "Release notes 0.4", "tools", 12 * MIN],
        ["c-cache", "Cache the product images", "shop", 3 * HOUR],
        ["c-dark", "Dark mode for the docs", "site", 20 * HOUR],
        ["c-garden", "Plan the garden layout page", "garden", 26 * HOUR],
        ["c-water", "Watering schedule widget", "garden", 3 * DAY],
        ["c-footer", "Fix the broken footer links", "site", 4 * DAY],
        ["c-lint", "Lint rules for imports", "tools", 7 * DAY],
        ["c-search", "Plant search with fuzzy matching", "garden", 10 * DAY],
      ]),
    };
  },
  cues: {
    // The new session's first step, once Claude Code has started in the folder.
    "first-row": host => {
      if (!lastStarted) throw new Error("No session was started from the phone");
      host.add(lastStarted, { kind: "step", id: "st1", tool: "Grep", title: "Searched “fonts.googleapis.com” in src", status: "done", detail: "2 files", at: host.now() });
      host.add(lastStarted, { kind: "step", id: "st2", tool: "Read", title: "Read src/layouts/Base.astro", status: "running", at: host.now() });
    },
  },
  firstPrompt(host, sessionId) {
    lastStarted = sessionId;
    host.session(sessionId, { state: "working", activity: "Thinking" });
  },
};

/** The demo's drawn pricing pages (DEMO_PICTURES in demo.ts), standing in for Chrome's screenshots. */
const PAGES: Record<"monthly" | "yearly", ImageRef> = {
  monthly: { id: "demo-monthly", type: "image/png", size: 182_000, width: 1280, height: 800 },
  yearly: { id: "demo-yearly", type: "image/png", size: 176_000, width: 1280, height: 800 },
};
const shot = (id: string, image: ImageRef, at: number): ThreadItem =>
  ({ kind: "step", id, tool: "mcp__afar__browser_screenshot", title: "Took a screenshot", status: "done", images: [image], at });

/** E: Claude in the person's own Chrome profile: the chosen profile reported first, every step on the phone, a new site asked. */
const chrome: DemoScene = (() => {
  const id = "s-pricing";
  const step = (stepId: string, tool: string, title: string, at: number): ThreadItem =>
    ({ kind: "step", id: stepId, tool: `mcp__afar__${tool}`, title, status: "done", at });
  return {
    computers: ["DEV-LAPTOP"],
    data(now: number): DemoData {
      return {
        sessions: [{ ...session(id, "Check the pricing page", "site", "working", "Opening the pricing page", now - 20_000),
          permissionMode: "acceptEdits", chrome: { profile: "Work", isConnected: true } }],
        threads: {
          [id]: [
            { kind: "user", id: "u1", text: "Open our pricing page and check the yearly toggle shows the right prices.", at: now - MIN, from: "phone" },
            said("c1", "I'll check it in Chrome.", now - 30_000),
            step("st1", "browser_choose_profile", "Chose Chrome profile “Work”", now - 25_000),
            said("profile-report", "I'm using the Work Chrome profile, the only one connected.", now - 22_000),
            { kind: "step", id: "st2", tool: "mcp__afar__browser_open", title: "Open example.com/pricing", status: "running", at: now - 20_000 },
          ],
        },
        decisions: [],
        tasks: {},
        projects: [place("site", now - 20_000)],
        conversations: conversations(now, [[id, "Check the pricing page", "site", 20_000]]),
      };
    },
    cues: {
      opened: host => host.patch(id, "st2", { status: "done", title: "Opened example.com/pricing" }),
      "shot-monthly": host => host.add(id, shot("st3", PAGES.monthly, host.now())),
      click: host => host.add(id, step("st4", "browser_act", "Clicked “Yearly”", host.now())),
      "shot-yearly": host => host.add(id, shot("st5", PAGES.yearly, host.now())),
      console: host => host.add(id, step("st6", "browser_console", "Read the page's console", host.now()), "price-badge.svg  Failed to load resource: 404"),
      network: host => {
        host.add(id, step("st7", "browser_network", "Looked at network requests", host.now()), "GET /api/plans?period=yearly  200");
        host.add(id, said("c2", "", host.now()));
        host.stream(id, "c2", "Yearly shows **$120** and **$290**. One console error: `price-badge.svg` returns 404.");
      },
      site: host => {
        host.session(id, { state: "waiting", activity: "Allow example.net?" });
        host.ask(siteDecision(id, host.now(), "Work"));
      },
    },
    answer(host, sessionId, answer) {
      const label = answer.answers?.[0]?.labels[0];
      if (answer.decisionId === "d-site") {
        host.add(sessionId, said("c3", allowsDemoSite(label) ? "Opening checkout." : "I won't open example.net. The pricing page itself is right.", host.now()));
        host.session(sessionId, { state: "idle", activity: "Done" });
      }
    },
  };
})();

/** The scene `search` names (`?demo&scene=<name>`), or undefined for the usual demo. */
export function demoScene(search: string): DemoScene | undefined {
  const name = new URLSearchParams(search).get("scene");
  switch (name) {
    case "leave-on-time": return leaveOnTime;
    case "approve": return approve;
    // F ends on the paired computer's home: the same computer as D.
    case "home": case "setup": return home;
    case "chrome": return chrome;
    case "agents": return agentsScene;
    default: return undefined;
  }
}

/** The scene names, for the recorder and the tests. */
export const SCENES = ["leave-on-time", "approve", "home", "chrome", "setup", "agents"] as const;
