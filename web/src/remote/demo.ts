// Demo client: scripted sessions so every screen and state can be built and reviewed
// without a computer, relay or keys. Loaded only in development or with ?demo.
import { parseMessage } from "@afar/protocol";
import { createSignal, type Accessor } from "solid-js";
import type { StartSettings } from "../model/start-settings";
import type {
  Account,
  AgentSummary,
  AgentView,
  BackgroundOutput,
  BackgroundStop,
  PairedPhone,
  Connection,
  Conversation,
  ConversationSearch,
  ConversationsState,
  Decision,
  DecisionAnswer,
  FoldersState,
  HandOffMode,
  HistoryState,
  HandOffProgress,
  ImageRef,
  ImageState,
  OpenResult,
  OpeningSession,
  PairingState,
  Project,
  ProjectsState,
  QueuedPrompt,
  RowChoice,
  SettingRow,
  Session,
  SlashCommand,
  StartEnvironment,
  StepDetail,
  Surface,
  TaskEntry,
  ThreadItem,
  Usage,
} from "../model/types";
import type { RemoteClient, SessionView } from "./client";
import { demoFiles, demoSentFiles } from "./demo-files";
import { keepUnchanged } from "./agents";
import { t } from "../i18n";
import { AGENT_TOOLS } from "../model/step-groups";
import { placeTaskCard } from "../model/tasks";
import { demoClosed, demoFolder, demoFolders } from "./demo-folders";
import { allowsDemoSite, demoScene, siteDecision, type DemoData, type SceneHost } from "./demo-scenes";
import { demoEarlierTurns } from "./demo-thread";
import { FILTER_WAIT_MS, lastSeen, NO_FOLDERS } from "./new-session";
import type { Outgoing } from "./wire";
import { demoAfarUpdate } from "./demo-afar-update";
import { demoVoice } from "./demo-voice";
import { demoSessionActions } from "./demo-session-actions";
import { newId } from "../model/ids";
import { inFilter, keepProjectFilter, readProjectFilter, type ProjectFilter } from "../model/project-filter";
import { leavesGap, mergedPage } from "./history-merge";
import { LiveState } from "./live-state";
import { modelName } from "../ui/thread/setting-labels";
import { widensMode } from "../ui/thread/mode-switch";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * The demo computer's plan windows. `&plan=week`: an account with only the
 * weekly window, 46% used, resetting on Wednesday at noon; `&plan=full`: its
 * 5-hour window full. Both windows otherwise.
 */
function demoPlan(plan: string | null, now: number): Usage {
  const wednesdayNoon = new Date(now);
  wednesdayNoon.setHours(12, 0, 0, 0);
  while (wednesdayNoon.getDay() !== 3 || wednesdayNoon.getTime() <= now) wednesdayNoon.setDate(wednesdayNoon.getDate() + 1);
  if (plan === "week") return { limits: [{ kind: "seven_day", percentUsed: 46, resetsAt: wednesdayNoon.getTime() }] };
  return {
    limits: [
      { kind: "five_hour", percentUsed: plan === "full" ? 100 : 62, resetsAt: now + 95 * MIN },
      { kind: "seven_day", percentUsed: 31, resetsAt: now + 4 * DAY },
    ],
  };
}

const now = Date.now();

/** Two made-up computers, so the home screen's computer chips show; a scene (demo-scenes.ts) names its own. */
export const DEMO_COMPUTERS: readonly [string, ...string[]] =
  (typeof location === "undefined" ? undefined : demoScene(location.search)?.computers) ?? ["DEV-LAPTOP", "build-server"];

const accounts: Account[] = [
  { id: "work", label: "Work", email: "dev@northwind.example", organization: "Northwind Studio", isOrganization: true, isDefault: false,
    isPreferred: true },
  { id: "personal", label: "Personal", email: "me@example.com", isOrganization: false, isDefault: false },
];

/** Claude Desktop and a terminal both open, so the new session's picker shows; VS Code listed to say why not. */
const environments: StartEnvironment[] = [
  { id: "desktop", canStart: true, isDefault: false },
  { id: "terminal", canStart: true, isDefault: false },
  { id: "vscode", canStart: false, reason: "vscode", isDefault: false },
];

/** The phones paired with the demo's computer, this one first. */
const demoPhones: PairedPhone[] = [
  { deviceId: "this", label: "iPhone · Safari", addedAt: now - 20 * DAY, lastSeen: now, isThis: true },
  { deviceId: "ipad", label: "iPad · Safari", addedAt: now - 6 * DAY, lastSeen: now - 2 * HOUR, isThis: false },
  { deviceId: "pixel", label: "Pixel 9 · Chrome", addedAt: now - 40 * DAY, lastSeen: now - 12 * DAY, isThis: false },
];

/** The sample sessions name their mode as a person would; the sheet works with Claude Code's values. */
const DEMO_MODES: Record<string, string> = { "Default": "default", "Accept edits": "acceptEdits" };

/** As a terminal session offers them to a phone: plan through /plan, every other mode only at the computer. */
function demoModeChoices(current: string, isDesktop = false): RowChoice[] {
  // Claude Desktop's own menu, in its order with its mark; one that does more is confirmed on the computer.
  if (isDesktop) {
    return ["auto", "default", "acceptEdits", "plan", "bypassPermissions"].map(value => ({
      value, ...(value === "auto" && { recommended: true }), ...(widensMode(current, value) && { confirm: "computer" }),
    }));
  }
  return ["default", "acceptEdits", "plan", "bypassPermissions"].map(value =>
    value === current || value === "plan" ? { value } : { value, disabled: value === "bypassPermissions" ? "start" : "computer" });
}

const initialSessions: Session[] = [
  {
    id: "s-checkout", title: "Fix checkout rounding", folder: "~/code/shop-api", surface: "cli",
    accountId: "work", state: "waiting", activity: "Run npm run migrate:dev?", updatedAt: now - 1 * MIN,
    model: "Opus 5.5", permissionMode: "default",
  },
  {
    id: "s-pricing", title: "Check the pricing page", folder: "~/code/site", surface: "desktop",
    accountId: "personal", email: "me@example.com", state: "waiting", activity: "Allow example.net?", updatedAt: now - 2 * MIN,
    model: "Sonnet 5.5", permissionMode: "acceptEdits",
    // Remote Control shows it in the Claude app too, so its sheet and home row say so.
    alsoVisible: true,
  },
  {
    id: "s-landing", title: "Landing page copy", folder: "~/code/site", surface: "desktop",
    accountId: "personal", state: "working", activity: "Editing src/pages/index.astro", updatedAt: now - 10_000,
    model: "Sonnet 5.5", permissionMode: "acceptEdits",
  },
  {
    id: "s-notes", title: "Release notes 0.4", folder: "~/code/tools", surface: "vscode",
    accountId: "work", state: "idle", activity: "Done", updatedAt: now - 12 * MIN,
    lastReply: "Two PRs had no description, so I described them from the diff.",
    changes: { files: 1, added: 24, removed: 3 },
    model: "Opus 5.5", permissionMode: "default",
  },
  {
    // Continued from the phone in the home folder: it runs on the computer with no window.
    id: "s-photos", title: "Rename the holiday photos", folder: "~", surface: "background",
    accountId: "work", state: "idle", activity: "Done", updatedAt: now - 25 * MIN,
    lastReply: "Renamed 86 photos by the day they were taken.",
    model: "Opus 5.5", permissionMode: "default",
  },
];

const MANY_FOLDERS = ["~/code/shop-api", "~/code/site", "~/code/tools", "~/code/mobile", "~/code/infra", "~/notes"];

/** Idle sessions spread over a few folders, the newest first, so a long sidebar has something to show. */
export function manySessions(count: number, at = now): Session[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => ({
    id: `s-many-${i + 1}`, title: `Session ${i + 1} in ${MANY_FOLDERS[i % MANY_FOLDERS.length]!.split("/").at(-1)}`,
    folder: MANY_FOLDERS[i % MANY_FOLDERS.length]!, surface: "cli" as const, accountId: "work", state: "idle" as const,
    activity: "Done", updatedAt: at - (30 + i * 7) * MIN, model: "Opus 5.5", permissionMode: "default",
  }));
}

/** Claude Code's task lists, pinned under each thread's header. */
const taskLists: Record<string, TaskEntry[]> = {
  "s-checkout": [
    { id: "a", text: "Keep cents as integers in cart.ts", status: "completed" },
    { id: "b", text: "Round once in orderTotal", status: "completed" },
    { id: "c", text: "Add a migration for stored totals", status: "in_progress" },
    { id: "d", text: "Run the test suite", status: "pending" },
  ],
};

/** Drawn pictures standing in for the computer's screenshots, so the viewer can be tried without one. */
function picture(title: string, tone: string, width: number, height: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="100%" height="100%" fill="${tone}"/><rect x="8%" y="10%" width="84%" height="14%" rx="12" fill="#fff" opacity=".85"/>` +
    `<rect x="8%" y="32%" width="40%" height="54%" rx="16" fill="#fff" opacity=".6"/><rect x="52%" y="32%" width="40%" height="54%" rx="16" fill="#fff" opacity=".6"/>` +
    `<text x="50%" y="18.5%" font-family="system-ui" font-size="${Math.round(height / 18)}" text-anchor="middle" fill="#222">${title}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_IMAGES: Record<string, ImageRef> = {
  monthly: { id: "demo-monthly", type: "image/png", size: 182_000, width: 1280, height: 800 },
  yearly: { id: "demo-yearly", type: "image/png", size: 176_000, width: 1280, height: 800 },
  hero: { id: "demo-hero", type: "image/png", size: 64_000, width: 800, height: 1000 },
  huge: { id: "demo-huge", type: "image/png", size: 9_400_000, width: 6000, height: 4000 },
};
const DEMO_PICTURES: Record<string, string> = {
  "demo-monthly": picture("Monthly · $12 / $29", "#c9d7f2", 1280, 800),
  "demo-yearly": picture("Yearly · $120 / $290", "#cfe8d6", 1280, 800),
  "demo-hero": picture("Ship faster", "#f2dcc9", 800, 1000),
};

const threads: Record<string, ThreadItem[]> = {
  "s-checkout": [
    { kind: "user", id: "u1", text: "Totals are off by a cent when a coupon applies. Find out why and fix it.", at: now - 9 * MIN, from: "computer" },
    { kind: "thinking", id: "th1", text: "Rounding probably happens per line before the discount is applied. Check cart.ts and the order totals test.", at: now - 9 * MIN },
    { kind: "step", id: "st1", tool: "Grep", title: "Searched “roundCents” in src", status: "done", detail: "src/cart.ts:41\nsrc/cart.ts:88\nsrc/order/totals.ts:12", at: now - 8 * MIN },
    { kind: "step", id: "st2", tool: "Read", title: "Read src/cart.ts", status: "done", at: now - 8 * MIN },
    {
      kind: "claude", id: "c1", at: now - 7 * MIN,
      markdown: "Found it. `applyCoupon` rounds **each line** before the discount, so three lines can each lose half a cent.\n\nPlan:\n1. Keep amounts in integer cents until the end.\n2. Round once in `orderTotal`.\n3. Add a test with the coupon case from the bug report.\n\nThe change goes in `src/cart.ts`:\n\n```ts\nconst cents = lines.reduce((sum, l) => sum + l.cents, 0);\nreturn Math.round(cents * (1 - discount));\n```",
    },
    { kind: "step", id: "st3", tool: "Edit", title: "Edited src/cart.ts", status: "done", detail: "+6 −4", at: now - 5 * MIN },
    { kind: "step", id: "st4", tool: "Write", title: "Created migrations/0042_cents.sql", status: "done", at: now - 2 * MIN },
  ],
  // Afar's own Chrome tools, worded as the computer words them (plugin/src/views/browser.ts).
  "s-pricing": [
    { kind: "user", id: "u1", text: "Open our pricing page and check the yearly toggle shows the right prices.", at: now - 3 * MIN, from: "phone" },
    { kind: "claude", id: "c1", markdown: "I'll check it in Chrome.", at: now - 3 * MIN },
    { kind: "step", id: "st1", tool: "mcp__afar__browser_choose_profile", title: "Chose Chrome profile “Personal”", status: "done", at: now - 3 * MIN },
    { kind: "step", id: "st2", tool: "mcp__afar__browser_open", title: "Opened example.com/pricing", status: "done", at: now - 3 * MIN },
    { kind: "step", id: "st3", tool: "mcp__afar__browser_screenshot", title: "Took a screenshot", status: "done", images: [DEMO_IMAGES.monthly!], at: now - 2 * MIN },
    { kind: "step", id: "st4", tool: "mcp__afar__browser_read", title: "Read the page", status: "done", at: now - 2 * MIN },
    { kind: "step", id: "st5", tool: "mcp__afar__browser_act", title: "Clicked “Yearly”", status: "done", at: now - 2 * MIN },
    { kind: "step", id: "st6", tool: "mcp__afar__browser_screenshot", title: "Took a screenshot", status: "done", images: [DEMO_IMAGES.yearly!], at: now - 2 * MIN },
    { kind: "step", id: "st7", tool: "Read", title: "Read design/pricing-full.png", status: "done", images: [DEMO_IMAGES.huge!], at: now - MIN },
    // Claude Desktop's SendUserFile: the files open and download from outside the project (demo-files.ts).
    {
      kind: "step", id: "st-sent", tool: "SendUserFile", title: "Sent 2 files", status: "done", at: now - MIN,
      sent: { caption: "The yearly view as it shows now, and the page saved as a zip.", files: demoSentFiles() },
    },
    {
      kind: "claude", id: "c2", at: now - MIN,
      markdown: "Yearly shows **$120** and **$290**, as the design has it. **Get Pro** goes to checkout on another site, so I'll check the yearly plan carries over.",
    },
  ],
  "s-landing": [
    { kind: "user", id: "u1", text: "Tighten the hero copy. One line, no buzzwords.", images: [DEMO_IMAGES.hero!], at: now - 4 * MIN, from: "computer" },
    { kind: "step", id: "st1", tool: "Read", title: "Read src/pages/index.astro", status: "done", at: now - 3 * MIN },
    { kind: "claude", id: "c1", markdown: "", at: now - 20_000 },
    { kind: "step", id: "st2", tool: "Edit", title: "Editing src/pages/index.astro", status: "running", at: now - 10_000 },
  ],
  "s-notes": [
    ...demoEarlierTurns(now),
    { kind: "user", id: "u1", text: "Draft release notes for 0.4 from the merged PRs.", at: now - 20 * MIN, from: "computer" },
    {
      kind: "step", id: "st1", tool: "Edit", title: "Edited CHANGELOG.md", status: "done", detail: "+5 −1", at: now - 13 * MIN,
      change: { file: "/home/dev/code/tools/CHANGELOG.md", added: 5, removed: 1 },
    },
    {
      kind: "step", id: "st2", tool: "Write", title: "Wrote docs/release-0.4.md", status: "done", detail: "+3 −0", at: now - 12 * MIN,
      change: { file: "/home/dev/code/tools/docs/release-0.4.md", added: 3, removed: 0 },
    },
    {
      kind: "claude", id: "c1", at: now - 12 * MIN,
      markdown: "Drafted `CHANGELOG.md` with **9 changes** under Added, Fixed and Changed:\n\n" +
        "| Section | Changes | Pull requests |\n|---|:---:|---|\n| Added | 4 | #212, #215, #219, #224 |\n| Fixed | 3 | #208, #221, #226 |\n| Changed | 2 | #210, #223 |\n\n" +
        "Two PRs had no description, so I described them from the diff.",
    },
  ],
};

const decisions: Record<string, Decision> = {
  "s-checkout": {
    kind: "command", id: "d-migrate", sessionId: "s-checkout", tool: "Bash", askedAt: now - 22 * MIN,
    command: "npm run migrate:dev -- --step 0042", cwd: "~/code/shop-api",
    choices: [
      { id: "yes", label: "Yes" },
      // Worded and held as the computer's suggestion reaches the phone (plugin/src/views/standing.ts).
      { id: "always", label: "Yes, and don't ask again for npm run migrate:dev commands in ~/code/shop-api", isLasting: true },
      { id: "no", label: "No, and tell Claude what to do differently", asksForText: true },
    ],
  },
  "s-pricing": siteDecision("s-pricing", now - 2 * MIN, "Personal"),
};

// Once the checkout migration is allowed, the session runs it and asks about a new test file,
// so a decision can be watched arriving and an edit's diff answered.
const MIGRATE = "npm run migrate:dev -- --step 0042";
const MIGRATE_REPLY = "Migration applied. Next, a test for the coupon case so the missing cent stays fixed.";
const DONE_REPLY = "Done. Totals round once now, and the new test covers the coupon case.";
const TEST_FILE = "/home/dev/code/shop-api/src/order/totals.test.ts";
const testDecision: Decision = {
  kind: "edit", id: "d-test", sessionId: "s-checkout", tool: "Write", file: TEST_FILE,
  diff: {
    added: 7, removed: 0, isNew: true, truncated: false,
    lines: [
      { type: "add", line: 1, text: "import { orderTotal } from './totals'" },
      { type: "add", line: 2, text: "" },
      { type: "add", line: 3, text: "test('a coupon keeps every cent', () => {" },
      { type: "add", line: 4, text: "  const cents = [333, 333, 334]" },
      { type: "add", line: 5, text: "  const total = orderTotal(cents, 0.1)" },
      { type: "add", line: 6, text: "  expect(total).toBe(900)" },
      { type: "add", line: 7, text: "})" },
    ],
  },
  choices: [
    { id: "yes", label: "Yes" },
    { id: "session", label: "Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session" },
    { id: "no", label: "No, and tell Claude what to do differently", asksForText: true },
  ],
};

const commands: SlashCommand[] = [
  { name: "compact", description: "Summarise the conversation to free up context", source: "built-in", takesArgs: true },
  { name: "review", description: "Review the current changes", source: "built-in", takesArgs: false },
  { name: "context", description: "Show how the context window is used", source: "built-in", takesArgs: false },
  { name: "deploy-preview", description: "Build and deploy a preview of this branch", source: "project", takesArgs: false },
];

/**
 * `?demo&rows=5000` puts that many earlier rows in front of every demo thread,
 * to check that a long session opens fast and scrolls smoothly. With `&images`,
 * every 20th of them is a step that drew an image, as Chrome's screenshots come.
 */
function earlierRows(count: number, hasImages = false): ThreadItem[] {
  const tools = ["Bash", "Read", "Edit", "Grep"];
  return Array.from({ length: count }, (_, i): ThreadItem => {
    const at = now - (count - i) * 4000;
    if (i % 25 === 0) return { kind: "user", id: `x${i}`, text: `Step ${i / 25 + 1}: keep going with the migration.`, at, from: "computer" };
    // Every other reply carries a code block, as long sessions do.
    if (i % 10 === 5) {
      return {
        kind: "claude",
        id: `x${i}`,
        markdown: `Batch **${i}** needed a guard in the importer:

\`\`\`ts
export function importBatch(rows: Row[], batch = ${i}): Result {
  const kept = rows.filter(row => row.sku !== undefined && row.qty > 0);
  for (const row of kept) store.upsert(row.sku, { qty: row.qty, batch, movedAt: Date.now() });
  return { moved: kept.length, skipped: rows.length - kept.length, batch };
}
\`\`\``,
        at,
      };
    }
    if (i % 5 === 0) {
      return {
        kind: "claude",
        id: `x${i}`,
        markdown: `Checked batch **${i}**. The importer skips rows without a \`sku\`, so I left those for the report.

- moved ${i * 3} rows
- 0 errors`,
        at,
      };
    }
    const tool = tools[i % tools.length]!;
    const images = hasImages && i % 20 === 7 ? [i % 40 === 7 ? DEMO_IMAGES.monthly! : DEMO_IMAGES.hero!] : undefined;
    return { kind: "step", id: `x${i}`, tool, title: `${tool} batch ${i}`, status: "done", detail: `${i % 7} changes`, at, ...(images && { images }) };
  });
}

/** What a finished row shows when opened, by tool. */
const STEP_DETAILS: Record<string, StepDetail> = {
  Edit: {
    status: "ready",
    truncated: false,
    diff: {
      added: 3, removed: 2, isNew: false, truncated: false,
      lines: [
        { type: "ctx", line: 39, text: "export function applyCoupon(lines: Line[], coupon: Coupon) {" },
        { type: "ctx", line: 40, text: "  return lines.map(line => {" },
        { type: "del", line: 41, text: "    const price = roundCents(line.price * (1 - coupon.rate));" },
        { type: "del", line: 42, text: "    return { ...line, price };" },
        { type: "add", line: 41, text: "    // Keep whole cents; orderTotal rounds once at the end." },
        { type: "add", line: 42, text: "    const cents = line.cents * (1 - coupon.rate);" },
        { type: "add", line: 43, text: "    return { ...line, cents };" },
        { type: "ctx", line: 44, text: "  });" },
        { type: "ctx", line: 45, text: "}" },
      ],
    },
  },
  Write: {
    status: "ready",
    truncated: false,
    diff: {
      added: 3, removed: 0, isNew: true, truncated: false,
      lines: [
        { type: "add", line: 1, text: "ALTER TABLE orders ADD COLUMN total_cents INTEGER;" },
        { type: "add", line: 2, text: "UPDATE orders SET total_cents = ROUND(total * 100);" },
        { type: "add", line: 3, text: "ALTER TABLE orders DROP COLUMN total;" },
      ],
    },
  },
  Read: {
    status: "ready",
    truncated: true,
    text: [
      "import { roundCents } from './money'",
      "",
      "export type Line = { sku: string; cents: number; qty: number }",
      "",
      "export function lineTotal(line: Line) {",
      "  return line.cents * line.qty",
      "}",
    ].join("\n"),
  },
};

/** Details for particular demo rows, by session and row. */
const ROW_DETAILS: Record<string, StepDetail> = {
  "s-notes/st1": {
    status: "ready",
    truncated: false,
    diff: {
      added: 5, removed: 1, isNew: false, truncated: false,
      lines: [
        { type: "ctx", line: 1, text: "# Changelog" },
        { type: "ctx", line: 2, text: "" },
        { type: "del", line: 3, text: "## Unreleased" },
        { type: "add", line: 3, text: "## 0.4.0" },
        { type: "add", line: 4, text: "" },
        { type: "add", line: 5, text: "- Added: export a report as CSV." },
        { type: "add", line: 6, text: "- Fixed: totals no longer drift by a cent with coupons." },
        { type: "add", line: 7, text: "- Changed: the importer skips rows without a SKU and lists them." },
        { type: "ctx", line: 8, text: "" },
        { type: "ctx", line: 9, text: "## 0.3.2" },
      ],
    },
  },
  "s-notes/st2": {
    status: "ready",
    truncated: false,
    diff: {
      added: 3, removed: 0, isNew: true, truncated: false,
      lines: [
        { type: "add", line: 1, text: "# Release 0.4" },
        { type: "add", line: 2, text: "" },
        { type: "add", line: 3, text: "Reports export to CSV, and coupon totals are exact to the cent." },
      ],
    },
  },
  "s-landing/st2": {
    status: "ready",
    truncated: false,
    diff: {
      added: 1, removed: 1, isNew: false, truncated: false,
      lines: [
        { type: "ctx", line: 11, text: "<section class=\"hero\">" },
        { type: "del", line: 12, text: "  <h1>The seamless, powerful way to build pages</h1>" },
        { type: "add", line: 12, text: "  <h1>Ship the page today. Edit it from anywhere.</h1>" },
        { type: "ctx", line: 13, text: "</section>" },
      ],
    },
  },
};

// `sessions`: how many conversations Claude Code keeps there, as the project filter lists them.
const place = (name: string, usedAt: number, sessions: number, isTrusted = true): Project =>
  ({ path: `/home/dev/code/${name}`, folder: `~/code/${name}`, name, usedAt, sessions, isTrusted });
const demoProjects: Project[] = [
  place("shop-api", now - MIN, 14), place("site", now - 10_000, 9), place("tools", now - 12 * MIN, 6),
  place("garden", now - 26 * HOUR, 3), place("sketchbook", now - 3 * DAY, 1, false),
];
const demoParents: Project[] = [{ path: "/home/dev/code", folder: "~/code", name: "code", isTrusted: true }];
const demoHome: Project = { path: "/home/dev", folder: "~", name: "dev", canOpen: true, sessions: 4 };

/**
 * Every conversation on the demo computer: the live sessions' own, one a Claude Code without Afar runs now
 * (`c-receipts`), and closed ones in each project and the home folder (never trusted: Claude Code asks there each time).
 */
const demoConversations: Conversation[] = ([
  ["s-checkout", "Fix checkout rounding", "shop-api", MIN],
  ["s-pricing", "Check the pricing page", "site", 2 * MIN],
  ["s-landing", "Landing page copy", "site", 10_000],
  ["s-notes", "Release notes 0.4", "tools", 12 * MIN],
  ["c-receipts", "Sort the tax receipts", "~", 40_000],
  ["s-photos", "Rename the holiday photos", "~", 25 * MIN],
  ["c-cache", "Cache the product images", "shop-api", 3 * HOUR],
  ["c-dark", "Dark mode for the docs", "site", 20 * HOUR],
  ["c-garden", "Plan the garden layout page", "garden", 26 * HOUR],
  ["c-downloads", "Clean up the Downloads folder", "~", 30 * HOUR],
  ["c-orders", "Paginate the orders endpoint", "shop-api", 2 * DAY],
  ["c-bump", "Script to bump versions", "tools", 2 * DAY + 3 * HOUR],
  ["c-brush", "Try a canvas brush engine", "sketchbook", 3 * DAY],
  ["c-water", "Watering schedule widget", "garden", 3 * DAY + 5 * HOUR],
  ["c-footer", "Fix the broken footer links", "site", 4 * DAY],
  ["c-limits", "Add rate limits to the API", "shop-api", 5 * DAY],
  ["c-webhooks", "Retry failed webhooks", "shop-api", 6 * DAY],
  ["c-disk", "Why is the disk full", "~", 6 * DAY + 2 * HOUR],
  ["c-lint", "Lint rules for imports", "tools", 7 * DAY],
  ["c-hero", "Compress the hero images", "site", 8 * DAY],
  ["c-node", "Upgrade to Node 24", "shop-api", 9 * DAY],
  ["c-search", "Plant search with fuzzy matching", "garden", 10 * DAY],
  ["c-flaky", "Find the flaky tests", "tools", 11 * DAY],
  ["c-fonts", "Self-host the web fonts", "site", 12 * DAY],
  ["c-pressure", "Pressure curves for the pen", "sketchbook", 13 * DAY],
  ["c-seed", "Seed data for local development", "shop-api", 14 * DAY],
  // Past the first page: found by a search, or with "Show older sessions".
  ["c-rss", "Add an RSS feed", "site", 16 * DAY],
  ["c-weather", "Weather API client", "garden", 18 * DAY],
  ["c-auth", "Explain the auth middleware", "shop-api", 20 * DAY],
  ["c-signing", "Set up commit signing", "~", 22 * DAY],
  ["c-slow", "Log slow queries", "shop-api", 25 * DAY],
  ["c-sitemap", "Sitemap for the blog", "site", 27 * DAY],
  ["c-env", "Move the config to environment variables", "shop-api", 28 * DAY],
] as const).map(([sessionId, title, name, ago]): Conversation => ({
  sessionId, title,
  ...(name === "~" ? { folder: "~", path: "/home/dev" } : { folder: `~/code/${name}`, path: `/home/dev/code/${name}` }),
  usedAt: now - ago, isTrusted: name !== "sketchbook" && name !== "~", ...(sessionId.startsWith("s-") && { isOpen: true }),
  ...(sessionId === "c-receipts" && { isActive: true }),
  // Claude Desktop ran it: it can be archived there.
  ...(sessionId === "c-dark" && { isDesktop: true }),
}));
/**
 * The demo computer's model menu as Claude Code offers it: aliases, the id each
 * runs on as an engine reports it, the variants under "More models". Sessions
 * keep the model's name ("Opus 5.5"), as the list shows it.
 */
const DEMO_MODEL_IDS: Record<string, string> = {
  default: "claude-opus-5-5", opus: "claude-opus-5-5", fable: "claude-fable-5-2", sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5", "opus[1m]": "claude-opus-5-5[1m]",
};
const DEMO_MORE = new Set(["opus[1m]", "opusplan"]);
function demoModelRow(name: string): SettingRow {
  const options = ["default", "opus", "fable", "sonnet", "haiku", "opus[1m]", "opusplan"];
  const value = options.find(o => o !== "default" && DEMO_MODEL_IDS[o] && modelName(DEMO_MODEL_IDS[o]!) === name) ?? "default";
  const choices = options.map(o => ({ value: o, ...(DEMO_MODEL_IDS[o] && { model: DEMO_MODEL_IDS[o] }), ...(DEMO_MORE.has(o) && { group: "more" }) }));
  return { key: "model", label: "Model", kind: "choice", value, options, choices };
}
/** The name a demo session keeps for the model a menu choice runs on. */
const demoModelName = (value: string) => modelName(DEMO_MODEL_IDS[value] ?? "") ?? value;

/** What a new session on the demo computer may start with, as a computer offers it with its projects; none with `&older`, as an older Afar. */
const DEMO_START: SettingRow[] = [
  { ...demoModelRow("Opus 5.5"), value: "default" },
  { key: "effort", label: "Effort", kind: "choice", value: "high", options: ["low", "medium", "high", "xhigh", "max"] },
  // One row per place, as a computer sends them: Claude Desktop's menu (its session in Bypass, so every mode), and the
  // terminal's, where Bypass waits on the person's yes at the computer.
  { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", environment: "desktop",
    options: ["auto", "default", "acceptEdits", "plan", "bypassPermissions"],
    choices: [{ value: "auto", recommended: true }, { value: "default" }, { value: "acceptEdits" }, { value: "plan" }, { value: "bypassPermissions" }] },
  { key: "permissionMode", label: "Permission mode", kind: "choice", value: "default", environment: "terminal",
    options: ["default", "acceptEdits", "plan", "auto"],
    choices: [{ value: "default" }, { value: "acceptEdits" }, { value: "plan" }, { value: "auto" }, { value: "bypassPermissions", disabled: "consent" }] },
];

/** How many conversations one page brings; the rest wait for "Show older sessions". */
const DEMO_PAGE = 24;

/** What a closed conversation's transcript shows when its thread is read. */
const CLOSED_REPLIES: Record<string, string> = {
  "c-cache": "Product images now go through the CDN with a **one-year** cache and a hash in the name, so a new image replaces the old one at once.",
  "c-garden": "The layout page draws beds on a grid. Drag a plant onto a bed to place it; spacing warnings show when two plants are too close.",
  "c-downloads": "Moved **214** installers older than 90 days to the trash and grouped the rest by type. Nothing was deleted for good.",
};
function transcriptOf(c: Conversation): ThreadItem[] {
  return [
    { kind: "user", id: `${c.sessionId}-u1`, text: `${c.title}.`, at: c.usedAt - 6 * MIN, from: "computer" },
    { kind: "step", id: `${c.sessionId}-s1`, tool: "Grep", title: `Searched the ${c.folder} folder`, status: "done", at: c.usedAt - 5 * MIN },
    { kind: "claude", id: `${c.sessionId}-c1`, markdown: CLOSED_REPLIES[c.sessionId] ?? "Done. The change is in and the tests pass.", at: c.usedAt - 4 * MIN },
  ];
}

/** The usual demo computer, when no scene is asked for. */
const DEFAULT_DATA: DemoData = {
  sessions: initialSessions, threads, decisions: Object.values(decisions), tasks: taskLists,
  projects: demoProjects, conversations: demoConversations,
};

/** What the thread's scrolling checks call on the page with `?demo&feed` (`window.__afarFeed`). */
export interface DemoFeed {
  /** Hold the next session start on this computer until its scripted reply arrives. */
  nextStart(reply: Promise<OpenResult>): void;
  /** The link to the demo computer changes while its cached thread remains open. */
  connection(state: Connection): void;
  /** A decision arriving at the remote, and the replies sent back to this demo computer. */
  ask(decision: Decision): void;
  answers: { sessionId: string; answer: DecisionAnswer }[];
  /** Refreshes wait, as on a computer that does not answer, until `answerRefresh`. */
  holdRefresh(): void;
  answerRefresh(): void;
  /** A row arrives, at the end or at `at`. */
  add(sessionId: string, item: ThreadItem, at?: number): void;
  patch(sessionId: string, itemId: string, patch: Partial<ThreadItem>): void;
  ids(sessionId: string): string[];
  /** A prompt waits for the turn to end. */
  queue(sessionId: string, text: string): void;
  /** A session's summary changes, as a live computer's do while its sessions work. */
  session(sessionId: string, patch: Partial<Session>): void;
  /** An agent as the computer answers for it, and its entry in the session's list of agents. */
  agent(sessionId: string, view: AgentView, entry: AgentSummary): void;
  /**
   * The thread is read again from the computer, as after finding it out of step: the same rows, as new objects.
   * With `page`, as after time away: the computer's newest `last` rows, with rows this phone missed meanwhile at
   * the end, merged with the rows held as the live client merges them (history-merge.ts).
   */
  resync(sessionId: string, page?: { last: number; missed?: ThreadItem[] }): void;
}

/**
 * What the thread's scrolling checks call on the page with `?demo&wire` (`window.__afarWire`): the computer's
 * messages, read by the live client's own state (live-state.ts), as a session's thread shows them on a phone.
 */
export interface DemoWire {
  /** One message from the computer, as the relay brings it. */
  apply(message: unknown): void;
  /** The older pages the thread asked for, oldest ask first: `last` is how many rows, `before` the row they go above. */
  asks: { sessionId: string; last: number; before?: string }[];
}

/** What a scene's recorder calls on the page (`window.__afarDemo`). */
export interface DemoCues {
  /** Runs the scene's next scripted step by name. */
  step(name: string): void;
  /** Clears a decision as if the computer answered Yes to it there. */
  resolveElsewhere(decisionId: string): void;
  /** The drawn picture behind a demo image, so the stage can draw the same page. */
  picture(id: string): string | undefined;
}

const matchesQuery = (c: Conversation, query: string) => `${c.title}\n${c.folder}`.toLowerCase().includes(query.toLowerCase());

/** The demo's last asks for conversations, as a live client would send them, oldest first. */
const demoAsks: Extract<Outgoing, { type: "conversations.get" }>[] = [];
const DEMO_ASKS_KEPT = 20;
function noteDemoAsk(ask: Extract<Outgoing, { type: "conversations.get" }>) {
  demoAsks.push(ask);
  if (demoAsks.length > DEMO_ASKS_KEPT) demoAsks.shift();
}
/** Read only, a copy each time (`window.__afarDemoAsks`): the e2e checks the filter's asks carry its paths. */
function showDemoAsks() {
  Object.defineProperty(globalThis, "__afarDemoAsks", { configurable: true, get: () => demoAsks.map(a => structuredClone(a)) });
}

/** The longer page asked for after a page read again left rows out, as the live client's next depth. */
const LONGER_PAGE = 150;
/** With `?demo&rows=2000&held`, the earlier rows stay on the demo computer but the newest of them, and come this many a time. */
const HELD_PAGE = 300;
/** How long the demo computer takes to send a page: a phone on 5G, a computer reading its transcript (`&wait=1500` for a slow one). */
const HELD_WAIT_MS = 450;
/** With `&cached`, the rows a cache keeps of a thread (remote/cache.ts), and how many newest ones it missed. */
const CACHED_ROWS = 300;
const CACHE_MISSED = 2;

export function createDemoClient(computerName: string = DEMO_COMPUTERS[0]): RemoteClient {
  const search = new URLSearchParams(location.search);
  const earlier = earlierRows(Math.min(20_000, Number(search.get("rows")) || 0), search.has("images"));
  const heldWaitMs = Math.min(10_000, Number(search.get("wait")) || HELD_WAIT_MS);
  // `&held`: older rows load as the reader scrolls up; `&held=fail` never sends them, to show the retry.
  const held = search.get("held");
  // `&slow=4000`: a thread's first page takes that long, as from a computer reading a very long transcript.
  const slowMs = Math.min(60_000, Number(search.get("slow")) || 0);
  // `&slow=4000&cached`: until then the thread shows what a cache keeps of it, its newest rows but the last few.
  const isCached = search.has("cached");
  const histories = new Map<string, [Accessor<HistoryState>, (v: HistoryState) => void]>();
  /** A thread's whole transcript on the demo computer while a page read again left rows of it out. */
  const transcripts = new Map<string, ThreadItem[]>();
  const scene = demoScene(location.search);
  showDemoAsks();
  const data = scene?.data(now) ?? DEFAULT_DATA;
  const [connection, setConnection] = createSignal<Connection>("live");
  // Every demo session shows its project in the Files panel. `&sessions=60`: that many sessions in all, the extra ones idle in a few more folders, for the sidebar's checks.
  const listed = [...data.sessions, ...manySessions(Math.min(200, Number(search.get("sessions")) || 0) - data.sessions.length)];
  const [sessions, setSessions] = createSignal<Session[]>(listed.map(s => ({ ...s, hasFiles: true })));
  /** Each session's effort as a phone set it; "auto" gives it back to the model's default, high here. */
  const [efforts, setEfforts] = createSignal<Record<string, string>>({});
  const project = demoFiles();
  const [waiting, setWaiting] = createSignal(data.decisions);
  const [tasks, setTasks] = createSignal(data.tasks);
  const [agentLists, setAgentLists] = createSignal(data.agents ?? {});
  const [agentViews, setAgentViews] = createSignal(data.agentViews ?? {});
  const [backgroundLists, setBackgroundLists] = createSignal(data.background ?? {});
  const [usage] = createSignal<Usage>(demoPlan(search.get("plan"), now));
  const [phones, setPhones] = createSignal<PairedPhone[]>();
  const [projects, setProjects] = createSignal<ProjectsState>({ status: "idle", projects: [], parents: [] });
  const [folders, setFolders] = createSignal<FoldersState>(NO_FOLDERS);
  let foldersAsk = 0;
  const [openings, setOpenings] = createSignal<Record<string, OpeningSession>>({});
  const [conversations, setConversations] = createSignal<ConversationsState>({ status: "idle", conversations: [] });
  const [found, setFound] = createSignal<ConversationSearch>({ status: "idle", query: "", conversations: [] });
  /** The demo computer's conversations as they stand, newest first: opening one marks it open. */
  let all = data.conversations;
  // The project filter, kept per demo computer as the live client keeps it per paired one.
  const [projectFilter, setFilterNow] = createSignal<ProjectFilter>(readProjectFilter(computerName));
  /** The conversations the computer sends for the filter's asks. */
  const mine = () => all.filter(c => inFilter(projectFilter(), c));
  const markOpen = (conversation: Conversation) => {
    all = [{ ...conversation, isOpen: true, usedAt: Date.now() }, ...all.filter(c => c.sessionId !== conversation.sessionId)];
    setConversations(state => ({ ...state, conversations: mine().slice(0, Math.max(DEMO_PAGE, state.conversations.length)) }));
  };
  /** An ask for conversations as the live client words it, noted for the e2e checks. */
  const ask = (more: Omit<Extract<Outgoing, { type: "conversations.get" }>, "type"> = {}) => {
    const paths = projectFilter().map(p => p.path);
    noteDemoAsk({ type: "conversations.get", ...(paths.length > 0 && { paths }), ...more });
  };
  const listConversations = () => {
    ask();
    setConversations(state => ({ ...state, status: "loading" }));
    setTimeout(() => setConversations({ status: "ready", conversations: mine().slice(0, DEMO_PAGE), hasMore: mine().length > DEMO_PAGE }), 1100);
  };
  const searchConversations = (query: string, isEverywhere = false) => {
    const q = query.trim();
    if (!q) return setFound({ status: "idle", query: "", conversations: [] });
    if (isEverywhere) noteDemoAsk({ type: "conversations.get", query: q });
    else ask({ query: q });
    const asked = { query: q, ...(isEverywhere && { isEverywhere: true }) };
    setFound({ status: "loading", ...asked, conversations: [] });
    const matching = () => (isEverywhere ? all : mine()).filter(c => matchesQuery(c, q));
    setTimeout(() => setFound(state => (state.query === q && state.isEverywhere === asked.isEverywhere
      ? { status: "ready", ...asked, conversations: matching() } : state)), 650);
  };
  let filterTimer: ReturnType<typeof setTimeout> | undefined;
  /** At once from what the phone holds, then asked again once the ticking stops, as the live client does. */
  const setProjectFilter = (filter: ProjectFilter) => {
    keepProjectFilter(computerName, filter);
    setFilterNow(filter);
    setConversations(state => (state.status === "idle" ? state : { status: "loading", conversations: mine().slice(0, DEMO_PAGE) }));
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      listConversations();
      if (found().query && !found().isEverywhere) searchConversations(found().query);
    }, FILTER_WAIT_MS);
  };
  const [pairing, setPairing] = createSignal<PairingState | undefined>();

  const itemSignals = new Map<string, [Accessor<ThreadItem[]>, (v: ThreadItem[]) => void]>();
  const queueSignals = new Map<string, [Accessor<QueuedPrompt[]>, (v: QueuedPrompt[]) => void]>();
  const [removed, setRemoved] = createSignal<Record<string, QueuedPrompt>>({});

  function items(id: string) {
    let s = itemSignals.get(id);
    if (!s) {
      const closed = all.find(c => c.sessionId === id);
      const rows = [...(held === null ? earlier : earlier.slice(-HELD_PAGE / 2)), ...(data.threads[id] ?? (closed ? transcriptOf(closed) : []))];
      // A session's task list shows as the card of its last turn, as the computer sends it.
      const placed = placeTaskCard(rows, tasks()[id] ?? [], rows.at(-1)?.at ?? now);
      const created = createSignal(slowMs ? (isCached ? placed.slice(-CACHED_ROWS, -CACHE_MISSED) : []) : placed);
      s = created;
      itemSignals.set(id, s);
      if (slowMs) {
        setTimeout(() => {
          created[1](placed);
          const [get, set] = history(id);
          set({ ...get(), isRead: true });
        }, slowMs);
      }
    }
    return s;
  }

  /** How much of `earlier` a demo thread still leaves on the demo computer. */
  function history(id: string) {
    let s = histories.get(id);
    if (!s) {
      const hasMore = held !== null && earlier.length > HELD_PAGE / 2;
      s = createSignal<HistoryState>({ hasMore, isLoading: false, isEarlier: false, depth: 50, isRead: !slowMs });
      histories.set(id, s);
    }
    return s;
  }

  function loadHeld(id: string) {
    const [get, set] = history(id);
    if (get().isEarlier) return;
    const transcript = transcripts.get(id);
    if (transcript) return void loadLonger(id, transcript);
    if (!get().hasMore) return;
    set({ ...get(), isEarlier: true, hasFailed: false });
    setTimeout(() => {
      if (held === "fail") return set({ ...get(), isEarlier: false, hasFailed: true });
      const [rows, setRows] = items(id);
      const shown = rows().findIndex(row => row.id.startsWith("x"));
      const from = earlier.findIndex(row => row.id === rows()[shown]?.id);
      const start = Math.max(0, from - HELD_PAGE);
      setRows([...earlier.slice(start, from), ...rows()]);
      set({ ...get(), isEarlier: false, hasMore: start > 0 });
    }, heldWaitMs);
  }

  /** The longer page after a page read again left rows out: the newest rows of the demo computer's transcript. */
  function loadLonger(id: string, transcript: ThreadItem[]) {
    const [get, set] = history(id);
    set({ ...get(), isEarlier: true, hasGap: false });
    setTimeout(() => {
      const [rows, setRows] = items(id);
      const page = structuredClone(transcript.slice(-LONGER_PAGE));
      const hasMore = transcript.length > page.length;
      const hasGap = leavesGap(rows(), page, hasMore);
      if (!hasGap) transcripts.delete(id);
      setRows(mergedPage(rows(), page, hasMore));
      set({ ...get(), isEarlier: false, hasGap });
    }, heldWaitMs);
  }

  function queue(id: string) {
    let s = queueSignals.get(id);
    if (!s) {
      s = createSignal<QueuedPrompt[]>([]);
      queueSignals.set(id, s);
    }
    return s;
  }

  function patchSession(id: string, patch: Partial<Session>) {
    setSessions(list => list.map(s => (s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s)));
  }

  /** Messages the scripted computer reads, in send order, at a new step or when its turn finishes. */
  function deliverQueued(id: string, promptId?: string) {
    const [get, set] = queue(id);
    const waiting = get();
    const taken = promptId === undefined ? waiting : waiting.filter(p => p.id === promptId);
    if (!taken.length) return;
    set(promptId === undefined ? [] : waiting.filter(p => p.id !== promptId));
    const [rows, setRows] = items(id);
    setRows([...rows(), ...taken.map((p): ThreadItem => ({
      kind: "user", id: p.id, text: p.text, from: "phone", at: Date.now(),
      ...(p.imageIds && { imageIds: p.imageIds }), ...(p.files && { files: p.files }),
    }))]);
  }

  function scriptedState(id: string, patch: Partial<Session>) {
    if (patch.state === "idle") deliverQueued(id);
    patchSession(id, patch);
  }

  function resolve(sessionId: string, decisionId: string, elsewhere = false): boolean {
    const decision = waiting().find(d => d.sessionId === sessionId && d.id === decisionId);
    if (!decision) return false;
    setWaiting(list => list.filter(d => d !== decision));
    if (!waiting().some(d => d.sessionId === sessionId)) patchSession(sessionId, { state: "working", activity: "Working" });
    emit("cleared", { sessionId, decisionId, elsewhere });
    return true;
  }

  /**
   * In a scene, what appears on the phone is posted to the page around it (the
   * recorder's stage), so the computer drawn there shows it at the same moment.
   */
  function emit(type: string, payload: unknown) {
    if (scene && typeof window !== "undefined" && window.parent !== window) {
      window.parent.postMessage({ source: "afar-demo", type, payload }, location.origin);
    }
  }

  function addItem(sessionId: string, item: ThreadItem) {
    if (item.kind === "step" || item.kind === "claude" || item.kind === "thinking") {
      const session = sessions().find(s => s.id === sessionId);
      if (session?.state === "working" && !session.waitsForTurn) deliverQueued(sessionId);
    }
    const [get, set] = items(sessionId);
    set([...get(), item]);
  }

  function patchItem(sessionId: string, itemId: string, patch: Partial<ThreadItem>) {
    const [get, set] = items(sessionId);
    set(get().map(i => (i.id === itemId ? { ...i, ...patch } as ThreadItem : i)));
  }

  /** A stop cancels this turn's remaining words and follow-up actions, even if a fresh prompt starts at once. */
  const turnTimers = new Map<string, Set<ReturnType<typeof setTimeout>>>();
  function laterInTurn(sessionId: string, action: () => void, delay: number) {
    const timers = turnTimers.get(sessionId) ?? new Set<ReturnType<typeof setTimeout>>();
    turnTimers.set(sessionId, timers);
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!timers.size) turnTimers.delete(sessionId);
      action();
    }, delay);
    timers.add(timer);
  }

  /** Writes a reply into Claude's row word by word, so the thread's live state is visible. */
  function stream(sessionId: string, itemId: string, text: string, onDone: () => void) {
    let cursor = 0;
    const next = () => {
      cursor = Math.min(text.length, cursor + 6);
      patchItem(sessionId, itemId, { markdown: text.slice(0, cursor) });
      emit("reply", { sessionId, itemId, text: text.slice(0, cursor), isDone: cursor === text.length });
      if (cursor < text.length) laterInTurn(sessionId, next, 180);
      else onDone();
    };
    laterInTurn(sessionId, next, 180);
  }

  // The landing-page reply starts streaming when its thread is first opened, so it is seen from the first word.
  let isLandingStarted = false;
  function startLanding() {
    if (isLandingStarted) return;
    isLandingStarted = true;
    const reply = "New hero: **“Ship the page today. Edit it from anywhere.”** It keeps the promise concrete and drops “seamless” and “powerful”.";
    stream("s-landing", "c1", reply, () => {
      patchItem("s-landing", "st2", {
        status: "done", title: "Edited src/pages/index.astro", detail: "+1 −1",
        change: { file: "/home/dev/code/site/src/pages/index.astro", added: 1, removed: 1 },
      });
      scriptedState("s-landing", { state: "idle", activity: "Done" });
    });
  }

  /** A session started or resumed from the phone with a first prompt: it works on it, then answers. */
  function runFirstPrompt(sessionId: string) {
    if (scene?.firstPrompt) return scene.firstPrompt(host, sessionId);
    patchSession(sessionId, { state: "working", activity: "Thinking" });
    const replyId = `r-${newId().slice(0, 6)}`;
    laterInTurn(sessionId, () => {
      addItem(sessionId, { kind: "claude", id: replyId, markdown: "", at: Date.now() });
      stream(sessionId, replyId, "On it. I read the folder first; here is what I found and what I changed.", () =>
        scriptedState(sessionId, { state: "idle", activity: "Done" }));
    }, 1200);
  }

  /** Lists a session the demo computer opened: after the terminal opens, as a real one does. */
  function listOpened(sessionId: string, title: string, folder: string, prompt?: string, surface: Surface = "cli", accountId = "work",
    settings: StartSettings = {}) {
    setTimeout(() => setOpenings(list => ({ ...list, [sessionId]: { name: title, folder, at: Date.now() } })), 900);
    setTimeout(() => {
      setOpenings(({ [sessionId]: _gone, ...rest }) => rest);
      const { effort } = settings;
      if (effort) setEfforts(now => ({ ...now, [sessionId]: effort }));
      setSessions(list => [{
        id: sessionId, title, folder, surface, accountId, state: "idle",
        activity: "Idle", updatedAt: Date.now(), model: demoModelName(settings.model ?? "default"), permissionMode: settings.permissionMode ?? "default",
      }, ...list.filter(s => s.id !== sessionId)]);
      if (prompt) runFirstPrompt(sessionId);
    }, 3000);
  }

  function afterMigrate() {
    addItem("s-checkout", { kind: "step", id: "st5", tool: "Bash", title: `Running ${MIGRATE}`, status: "running", at: Date.now() });
    laterInTurn("s-checkout", () => {
      patchItem("s-checkout", "st5", { status: "done", title: `Ran ${MIGRATE}`, detail: "1 migration applied" });
      addItem("s-checkout", { kind: "claude", id: "c2", markdown: "", at: Date.now() });
      stream("s-checkout", "c2", MIGRATE_REPLY, () => laterInTurn("s-checkout", () => {
        setWaiting(list => [...list, { ...testDecision, askedAt: Date.now() }]);
        patchSession("s-checkout", { state: "waiting", activity: "Create src/order/totals.test.ts?" });
      }, 500));
    }, 1400);
  }

  /** The site question answered: checkout opens in Claude's tab, or Claude leaves it. */
  function afterSite(isAllowed: boolean) {
    if (!isAllowed) {
      addItem("s-pricing", { kind: "claude", id: "c3", markdown: "I won't open example.net. The pricing page itself is right.", at: Date.now() });
      scriptedState("s-pricing", { state: "idle", activity: "Done" });
      return;
    }
    addItem("s-pricing", { kind: "step", id: "st8", tool: "mcp__afar__browser_navigate", title: "Go to pay.example.net/checkout", status: "running", at: Date.now() });
    laterInTurn("s-pricing", () => {
      patchItem("s-pricing", "st8", { status: "done", title: "Went to pay.example.net/checkout" });
      addItem("s-pricing", { kind: "claude", id: "c3", markdown: "Checkout opens on **Pro, yearly** at $290. The toggle carries through.", at: Date.now() });
      scriptedState("s-pricing", { state: "idle", activity: "Done" });
    }, 1200);
  }

  /** What a scene's script does to this computer; each change also goes to the stage (`emit`). */
  const host: SceneHost = {
    add(sessionId, item, terminal) {
      addItem(sessionId, item);
      emit("row", { sessionId, item, terminal });
    },
    patch(sessionId, itemId, patch, terminal) {
      patchItem(sessionId, itemId, patch);
      emit("row", { sessionId, item: items(sessionId)[0]().find(i => i.id === itemId), terminal });
    },
    stream: (sessionId, itemId, text, onDone) => stream(sessionId, itemId, text, () => onDone?.()),
    session: scriptedState,
    ask(decision) {
      setWaiting(list => [...list.filter(d => d.id !== decision.id), decision]);
      emit("decision", decision);
    },
    tasks(sessionId, list) {
      setTasks(all => ({ ...all, [sessionId]: list }));
      const [get, set] = items(sessionId);
      set(placeTaskCard(get(), list, Date.now()));
    },
    agents: (sessionId, list) => setAgentLists(all => ({ ...all, [sessionId]: keepUnchanged(all[sessionId] ?? [], list) })),
    agentView: agent => setAgentViews(all => ({ ...all, [agent.id]: agent })),
    now: () => Date.now(),
  };

  // `?demo&feed`: rows arrive, grow and change on call, for the thread's scrolling checks (no scene needed).
  let feedAnswers: DemoFeed["answers"] | undefined;
  let nextStart: Promise<OpenResult> | undefined;
  let refreshHeld: { answered: Promise<void>; answer: () => void } | undefined;
  if (new URLSearchParams(location.search).has("feed")) {
    feedAnswers = [];
    const feed: DemoFeed = {
      nextStart(reply) { nextStart = reply; },
      connection: setConnection,
      ask(decision) {
        host.ask(decision);
        patchSession(decision.sessionId, { state: "waiting" });
      },
      answers: feedAnswers,
      holdRefresh() {
        let answer = () => {};
        refreshHeld = { answered: new Promise<void>(resolve => (answer = resolve)), answer };
      },
      answerRefresh() {
        refreshHeld?.answer();
        refreshHeld = undefined;
      },
      add: (sessionId, item, at) => {
        const [get, set] = items(sessionId);
        const list = [...get()];
        list.splice(at ?? list.length, 0, item);
        set(list);
      },
      patch: patchItem,
      ids: sessionId => items(sessionId)[0]().map(item => item.id),
      queue: (sessionId, text) => {
        const [get, set] = queue(sessionId);
        set([...get(), { id: newId(), text, isHeld: true }]);
      },
      session: patchSession,
      agent(sessionId, view, entry) {
        setAgentViews(all => ({ ...all, [view.id]: view }));
        setAgentLists(all => ({ ...all, [sessionId]: [...(all[sessionId] ?? []).filter(a => a.id !== entry.id), entry] }));
      },
      resync: (sessionId, page) => {
        const [get, set] = items(sessionId);
        const [state, setState] = history(sessionId);
        const rows = get();
        setState({ ...state(), isLoading: true });
        set([]);
        setTimeout(() => {
          const transcript = [...rows, ...(page?.missed ?? [])];
          const newest = structuredClone(page ? transcript.slice(-page.last) : rows);
          const hasMore = transcript.length > newest.length;
          const hasGap = leavesGap(rows, newest, hasMore);
          // Rows left out: the longer page "Load earlier" asks for next reads them from here.
          if (hasGap) transcripts.set(sessionId, transcript);
          set(page ? mergedPage(rows, newest, hasMore) : newest);
          setState({ ...state(), isLoading: false, hasGap });
        }, heldWaitMs);
      },
    };
    (globalThis as { __afarFeed?: DemoFeed }).__afarFeed = feed;
  }

  // `?demo&wire`: threads show what the checks feed the live client's state, not the demo's rows.
  const wire = search.has("wire") ? new LiveState(undefined, () => {}) : undefined;
  const wireAsks: DemoWire["asks"] = [];
  if (wire) {
    const hook: DemoWire = {
      apply(message) {
        const parsed = parseMessage(message);
        if (!parsed.ok) throw parsed.error;
        wire.apply(parsed.message);
      },
      asks: wireAsks,
    };
    (globalThis as { __afarWire?: DemoWire }).__afarWire = hook;
  }

  if (scene) {
    const cues: DemoCues = {
      step(name) {
        const cue = scene.cues[name];
        if (!cue) throw new Error(`This scene has no step "${name}"`);
        cue(host);
      },
      resolveElsewhere(decisionId) {
        const decision = waiting().find(d => d.id === decisionId);
        if (!decision) throw new Error(`No decision "${decisionId}" is waiting`);
        resolve(decision.sessionId, decisionId, true);
        scene.answer?.(host, decision.sessionId, { decisionId, choiceIds: ["yes"] });
      },
      picture: id => DEMO_PICTURES[id],
    };
    (globalThis as { __afarDemo?: DemoCues }).__afarDemo = cues;
  }

  function afterTest() {
    addItem("s-checkout", {
      kind: "step", id: "st6", tool: "Write", title: "Created src/order/totals.test.ts", status: "done", detail: "+7 −0", at: Date.now(),
      change: { file: TEST_FILE, added: 7, removed: 0 },
    });
    laterInTurn("s-checkout", () => {
      addItem("s-checkout", { kind: "claude", id: "c3", markdown: DONE_REPLY, at: Date.now() });
      scriptedState("s-checkout", { state: "idle", activity: "Done" });
    }, 1200);
  }

  // Pin, rename and delete, answered as a computer with this Afar would (demo-session-actions.ts).
  const sessionActions = demoSessionActions({
    desktopArchives: search.has("archive"),
    isRunning: id => sessions().some(s => s.id === id && (s.state === "working" || s.state === "waiting")) ||
      all.some(c => c.sessionId === id && c.isActive === true),
    renamed(id, title) {
      all = all.map(c => (c.sessionId === id ? { ...c, title } : c));
      setSessions(list => list.map(s => (s.id === id ? { ...s, title } : s)));
    },
    deleted(id) {
      all = all.filter(c => c.sessionId !== id);
      setSessions(list => list.filter(s => s.id !== id));
    },
    isDesktop: id => sessions().some(s => s.id === id && s.surface === "desktop") || all.some(c => c.sessionId === id && c.isDesktop === true),
    describe(id) {
      const c = all.find(c => c.sessionId === id);
      const title = c?.title ?? sessions().find(s => s.id === id)?.title;
      return title === undefined ? undefined : { title, ...(c?.path && { path: c.path }) };
    },
  });

  // `&update`: the demo computer offers a newer Afar and installs it when asked (demo-afar-update.ts).
  const afarUpdate = demoAfarUpdate(search.get("update") ?? undefined);
  // Voice typing, on; `&voice=off` turns it on at the first tap (demo-voice.ts).
  const voice = demoVoice(search.get("voice") ?? undefined);

  return {
    connection,
    linkKind: () => "direct",
    slowness: () => undefined,
    linkTimes: () => ({ liveSince: now, heardAt: Date.now() }),
    revoked: () => false,
    computer: () => ({ name: computerName, fingerprint: "7F3A 91C2 0B4E" }),
    sessions: () => sessionActions.sessions(sessions()),
    accounts: () => accounts,
    canStartOnAccount: () => true,
    environments: () => environments,
    usage,
    waiting,
    pairing,

    pair() {
      setPairing({ step: "connecting" });
      setTimeout(() => setPairing({ step: "confirm", code: "482 913", computer: computerName }), 900);
      setTimeout(() => setPairing({ step: "paired" }), 4200);
    },
    async unpair() {
      setPairing(undefined);
    },
    close() {},

    projects,
    loadProjects() {
      setProjects(state => ({ ...state, status: "loading" }));
      setTimeout(() => setProjects({ status: "ready", projects: data.projects, parents: demoParents, home: demoHome, ...(!search.has("older") && { settings: DEMO_START }) }), 700);
    },
    folders,
    browseFolders(path, folder = path ?? "") {
      const ask = ++foldersAsk;
      setFolders({ ...NO_FOLDERS, status: "loading", ...(path !== undefined && { path }), folder });
      setTimeout(() => ask === foldersAsk && setFolders(demoFolders(path)), 500);
    },
    openSession(path, name, trust, prompt, account, settings, carried, environment): Promise<OpenResult> {
      if (nextStart) {
        const reply = nextStart;
        nextStart = undefined;
        return reply;
      }
      // Match the launcher's firstPrompt: commands are available once the session has opened.
      if (prompt && /^\s*\/[A-Za-z0-9.:_-]+(\s|$)/.test(prompt)) return Promise.resolve({ reason: "bad-request" });
      const listed = data.projects.find(p => p.path === path) ?? demoFolder(path);
      const parent = demoParents.find(p => p.path === path) ?? demoFolder(path);
      const closed = demoClosed(path);
      if (closed === "root") return Promise.resolve({ reason: closed });
      // The home folder is asked about every time, and its session runs with no window.
      const isHome = closed === "home-folder" && !name;
      if (!name && (listed?.isTrusted === false || isHome) && !trust) return Promise.resolve({ reason: "not-trusted" });
      const folderName = name ?? listed?.name ?? "project";
      const folder = name ? `${parent?.folder ?? path}/${name}` : listed?.folder ?? path;
      const sessionId = `s-new-${newId().slice(0, 8)}`;
      const title = prompt ? prompt.slice(0, 48) : folderName;
      // Photos and files go with the first prompt, as the live computer gets them once the session is listed.
      const photos = carried?.photos ?? [];
      const attached = carried?.files ?? [];
      const images = { ...(photos.length && { imageIds: photos.map(p => p.id) }), ...(attached.length && { files: attached.map(f => f.name) }) };
      if (attached.length) void project.save(attached);
      if (prompt || photos.length || attached.length) {
        items(sessionId)[1]([{ kind: "user", id: `${sessionId}-u1`, text: prompt ?? "", ...images, at: Date.now(), from: "phone" }]);
      }
      markOpen({ sessionId, title, folder, path: name ? `${path}/${name}` : path, usedAt: Date.now(), isTrusted: !isHome });
      // In Claude Desktop, or in a terminal under the account picked.
      listOpened(sessionId, title, folder, prompt, isHome ? "background" : environment === "desktop" ? "desktop" : "cli",
        environment === "desktop" ? "default" : account, settings);
      return new Promise(resolve => setTimeout(() => resolve({ sessionId }), 1000));
    },
    conversations: () => sessionActions.conversations(conversations()),
    loadConversations: listConversations,
    loadOlderConversations() {
      ask(lastSeen(conversations().conversations));
      setConversations(state => ({ ...state, status: "loading" }));
      setTimeout(() => setConversations({ status: "ready", conversations: mine() }), 700);
    },
    foundConversations: () => sessionActions.conversations(found()),
    searchConversations,
    projectFilter,
    setProjectFilter,
    resumeSession(asked, trust, prompt, _anyway, carried): Promise<OpenResult> {
      // Found by its id, as the live computer finds it: a thread opened by a link may wake it before its list came.
      const conversation = all.find(c => c.sessionId === asked.sessionId) ?? asked;
      if (conversation.isTrusted === false && !trust) return Promise.resolve({ reason: "not-trusted" });
      const { sessionId, folder } = conversation;
      const name = conversation.title || folder.slice(folder.lastIndexOf("/") + 1);
      // Photos and files go with the prompt, as the live computer gets them once the session is listed.
      const photos = carried?.photos ?? [];
      const attached = carried?.files ?? [];
      const images = { ...(photos.length && { imageIds: photos.map(p => p.id) }), ...(attached.length && { files: attached.map(f => f.name) }) };
      if (attached.length) void project.save(attached, undefined, folder);
      if (prompt || photos.length || attached.length) {
        addItem(sessionId, { kind: "user", id: `${sessionId}-p${Date.now()}`, text: prompt ?? "", ...images, at: Date.now(), from: "phone" });
      }
      markOpen(conversation);
      listOpened(sessionId, name, folder, prompt, folder === "~" ? "background" : "cli");
      return new Promise(resolve => setTimeout(() => resolve({ sessionId }), 1000));
    },

    open(sessionId): SessionView {
      if (sessionId === "s-landing") startLanding();
      const [get] = items(sessionId);
      const [q] = queue(sessionId);
      const shown = {
        opening: () => openings()[sessionId],
        items: get,
        queue: q,
        removed: () => removed()[sessionId],
        decision: () => waiting().find(d => d.sessionId === sessionId),
        tasks: () => tasks()[sessionId] ?? [],
        agents: () => agentLists()[sessionId] ?? [],
        background: () => backgroundLists()[sessionId] ?? [],
        history: history(sessionId)[0],
        loadEarlier: () => loadHeld(sessionId),
        close() {},
      };
      if (!wire) return shown;
      return {
        ...shown,
        decision: () => wire.waiting().find(d => d.sessionId === sessionId) ?? shown.decision(),
        items: wire.thread(sessionId)[0],
        queue: wire.queue(sessionId)[0],
        removed: wire.removed(sessionId)[0],
        background: wire.background(sessionId)[0],
        tasks: wire.tasks(sessionId)[0],
        history: wire.history(sessionId)[0],
        loadEarlier() {
          const asked = wire.askEarlier(sessionId);
          if (asked) wireAsks.push({ sessionId, last: asked.depth, ...(asked.before !== undefined && { before: asked.before }) });
        },
      };
    },

    async sendPrompt(sessionId, text, photos = [], attached = [], progress) {
      const session = sessions().find(s => s.id === sessionId);
      // The files as the computer names them in the prompt: where it saved them, in the session's folder.
      const saved = attached.length ? await project.save(attached, progress, session?.folder) : [];
      const images = { ...(photos.length && { imageIds: photos.map(p => p.id) }), ...(saved.length && { files: saved }) };
      if (wire) {
        wire.addOwnPrompt(sessionId, newId(), text, images.imageIds, images.files, photos);
        return;
      }
      if (session?.state === "working") {
        const [get, set] = queue(sessionId);
        set([...get(), { id: newId(), text, isHeld: true, ...images, ...(photos.length && { photos }) }]);
        emit("prompt", { sessionId, text, isQueued: true });
        return;
      }
      const [get, set] = items(sessionId);
      set([...get(), { kind: "user", id: newId(), text, ...images, at: Date.now(), from: "phone" }]);
      patchSession(sessionId, { state: "working", activity: "Thinking" });
      emit("prompt", { sessionId, text });
    },
    async cancelQueued(sessionId, promptId) {
      if (wire) return wire.markRemoving(sessionId, promptId);
      const [get, set] = queue(sessionId);
      const item = get().find(p => p.id === promptId);
      if (!item?.isHeld) return;
      set(get().filter(p => p !== item));
      setRemoved(previous => ({ ...previous, [sessionId]: item }));
    },
    /** As the computer does: the message enters the running turn, its row in place of the queued bubble. */
    async sendQueuedNow(sessionId, promptId) {
      if (wire) return wire.markNow(sessionId, promptId);
      deliverQueued(sessionId, promptId);
    },
    async stopTurn(sessionId) {
      turnTimers.get(sessionId)?.forEach(timer => clearTimeout(timer));
      turnTimers.delete(sessionId);
      const [rows, setRows] = items(sessionId);
      setRows(rows().map(row => row.kind === "step" && row.status === "running" && !AGENT_TOOLS.has(row.tool)
        ? { ...row, status: "failed", detail: t("thread.interrupted") } : row));
      patchSession(sessionId, { state: "idle", activity: "Stopped" });
    },
    // One device here: its own unread marks are all there is.
    markSeen() {},
    async answer(sessionId, answer: DecisionAnswer) {
      if (wire?.waiting().some(d => d.sessionId === sessionId && d.id === answer.decisionId)) {
        wire.resolveDecision(sessionId, answer.decisionId);
        feedAnswers?.push({ sessionId, answer });
        return;
      }
      if (!resolve(sessionId, answer.decisionId)) return;
      feedAnswers?.push({ sessionId, answer });
      if (scene) return scene.answer?.(host, sessionId, answer);
      if (answer.choiceIds[0] === "no") return;
      if (answer.decisionId === "d-migrate") afterMigrate();
      if (answer.decisionId === "d-test") afterTest();
      if (answer.decisionId === "d-site") afterSite(allowsDemoSite(answer.answers?.[0]?.labels[0]));
    },

    async commands() {
      return commands;
    },
    knownCommands: () => commands,
    async runCommand() {},
    settings(sessionId) {
      return () => {
        const session = sessions().find(s => s.id === sessionId);
        const mode = DEMO_MODES[session?.permissionMode ?? ""] ?? session?.permissionMode ?? "default";
        const modes = demoModeChoices(mode, session?.surface === "desktop");
        return {
          status: "ready" as const,
          rows: [
            demoModelRow(session?.model ?? "Opus 5.5"),
            { key: "permissionMode", label: "Permission mode", kind: "choice", value: mode,
              options: modes.filter(c => !c.disabled).map(c => c.value), choices: modes },
            // The effort its last step asked for, as a real computer hears it; fast mode cannot be read back.
            { key: "effort", label: "Effort", kind: "choice", value: efforts()[sessionId] ?? "high",
              options: ["low", "medium", "high", "xhigh", "max", "auto"] },
            { key: "fast", label: "Fast mode", kind: "choice", value: "", options: ["on", "off"] },
          ],
          usage: {
            contextTokens: 84_000, contextWindow: 200_000, contextPercent: 42,
            limits: [
              { kind: "five_hour", percentUsed: 83, resetsAt: Date.now() + 95 * 60_000 },
              { kind: "seven_day", percentUsed: 31, resetsAt: Date.now() + 4 * 86_400_000 },
            ],
          },
          canHide: true,
        };
      };
    },
    listFiles: (_sessionId, path, showHidden) => project.list(path, showHidden),
    searchFiles: (_sessionId, query, showHidden) => project.search(query, showHidden),
    fileDownload: (_sessionId, path) => project.download(path),
    changedFiles: () => project.changed(),
    image(_sessionId, ref) {
      const [state, setState] = createSignal<ImageState>({ status: "loading" });
      const url = DEMO_PICTURES[ref.id];
      setTimeout(() => setState(url ? { status: "ready", url } : { status: "too-large" }), 450);
      return state;
    },
    /** As the computer holds it, after a moment; one the demo has not drawn is not there. */
    agent(_sessionId, agentId) {
      const [ready, setReady] = createSignal(false);
      setTimeout(() => setReady(true), 350);
      return () => {
        const agent = agentViews()[agentId];
        return !ready() ? { status: "loading" } : agent ? { status: "ready", agent } : { status: "unavailable" };
      };
    },
    refreshAgent() {},
    /** What the command printed, after a moment, as the computer reads its file. */
    backgroundOutput(_sessionId, taskId) {
      const [state, setState] = createSignal<BackgroundOutput>({ status: "loading" });
      const text = data.backgroundOutputs?.[taskId];
      setTimeout(() => setState(text === undefined ? { status: "none", reason: "no-file" } : { status: "ready", text, isCut: false }), 300);
      return state;
    },
    /** The demo's commands stop when asked, as TaskStop stops one where the session's rules allow it. */
    stopBackground(sessionId, taskId) {
      const [state, setState] = createSignal<BackgroundStop>({ step: "asking" });
      setTimeout(() => {
        setBackgroundLists(all => ({ ...all, [sessionId]: (all[sessionId] ?? []).map(task => (task.id === taskId
          ? { ...task, status: "stopped" as const, endedAt: Date.now() } : task)) }));
        setState({ step: "stopped" });
      }, 400);
      return state;
    },
    stepDetail(sessionId, stepId) {
      const step = items(sessionId)[0]().find(item => item.id === stepId);
      const tool = step?.kind === "step" ? step.tool : "";
      const [detail, setDetail] = createSignal<StepDetail>({ status: "loading" });
      setTimeout(() => setDetail(ROW_DETAILS[`${sessionId}/${stepId}`] ?? STEP_DETAILS[tool] ?? { status: "ready", truncated: false }), 350);
      return detail;
    },
    async setConfig(sessionId, key, value) {
      if (key === "model") patchSession(sessionId, { model: demoModelName(String(value)) });
      if (key === "permissionMode") patchSession(sessionId, { permissionMode: String(value) });
      if (key === "effort") setEfforts(now => ({ ...now, [sessionId]: value === "auto" ? "high" : String(value) }));
      if (key === "hidden" && value === true) setSessions(list => list.filter(s => s.id !== sessionId));
    },

    pushKey: () => undefined,
    async sendPush() {},

    async chooseChromeProfile(sessionId, decisionId, profile) {
      if (!resolve(sessionId, decisionId)) return;
      patchSession(sessionId, { chrome: { profile: profile.name, isConnected: true }, activity: `Chrome: ${profile.name}` });
    },

    loadAccounts() {},
    // The demo computer is always there and answers at once, unless a check holds it; the screens ask for their
    // lists again themselves.
    async refresh() { await refreshHeld?.answered; },
    catchUp() {},

    phones,
    loadPhones() {
      setTimeout(() => setPhones(list => list ?? demoPhones), 300);
    },
    async removePhone(deviceId) {
      setPhones(list => list?.filter(p => p.deviceId !== deviceId));
    },
    handOff(sessionId, accountId, mode: HandOffMode, restart) {
      const [progress, setProgress] = createSignal<HandOffProgress>({ step: "copying" });
      const source = sessions().find(s => s.id === sessionId);
      setTimeout(() => {
        if (!restart) {
          setProgress({ step: "done", newSessionId: sessionId, isRestarted: false });
          return;
        }
        setProgress({ step: "restarting" });
        setTimeout(() => {
          const newId = `${sessionId}-${accountId}`;
          if (source) {
            const copy: Session = { ...source, id: newId, accountId, state: "idle", activity: "Resumed", updatedAt: Date.now() };
            setSessions(list => [copy, ...list.filter(s => mode === "copy" || s.id !== sessionId)]);
            items(newId)[1](items(sessionId)[0]());
          }
          setProgress({ step: "done", newSessionId: newId, isRestarted: true });
        }, 1600);
      }, 1200);
      return progress;
    },
    pins: sessionActions.pins,
    setPinned: sessionActions.setPinned,
    canChangeSessions: sessionActions.canChange,
    changeSession: sessionActions.change,
    canArchiveSessions: sessionActions.canArchive,
    archivedSessions: sessionActions.archived,
    loadArchived: sessionActions.loadArchived,
    afarUpdate: afarUpdate.offer,
    afarUpdating: afarUpdate.progress,
    updateAfar: afarUpdate.update,
    voice: voice.offer,
    voiceSetup: voice.setup,
    turnOnVoice: voice.turnOn,
    hearRecording: voice.hear,
  };
}
