// Claude's cursor and frame in a tab it acts in (docs/chrome-link.md, "Cursor
// and frame"). Before a click, hover, typing, key or scroll step the mod asks
// for a cue (`overlay.step`): the page script (src/content/overlay.ts) draws
// the cursor gliding to the target, and the cue answers once the glide is
// over, so the real input lands as the cursor arrives. The script runs in the
// extension's isolated world through the extension's own debugger session,
// never as the page's script or a host call, so it opens no held-request
// window (guard.ts). Screenshots are taken with it hidden, and it leaves the
// page before a tab is detached.
import type { ChromeApi } from "../chrome-api";
import { type Box, GLIDE_MAX_MS, type Point, quadBox, quadCentre } from "../content/geometry";
import type { CueKind } from "../content/overlay";
import { INPUT_WORLD, OVERLAY_GLOBAL } from "./user-input";

declare const __AFAR_OVERLAY__: string | undefined;
/** The page script, bundled in by scripts/build.mjs; tests pass their own. */
const SOURCE = typeof __AFAR_OVERLAY__ === "string" ? __AFAR_OVERLAY__ : "";

/** A label names the element in at most this many characters. */
export const LABEL_CHARS = 40;
/** The overlay may still be in the page this long after its last cue (it fades after 8 s). */
const SHOWN_MS = 10_000;
/** Taking the overlay out never holds up a detach longer than this. */
const REMOVE_WAIT_MS = 1_000;

export const KINDS: readonly CueKind[] = ["click", "type", "hover", "key", "scroll"];

/** Each step's verb, from _locales. */
const VERB_KEYS: Record<CueKind, string> = {
  click: "cursorClick",
  type: "cursorType",
  hover: "cursorHover",
  key: "cursorPress",
  scroll: "cursorScroll",
};

export interface StepCue {
  kind: CueKind;
  /** Where the input lands; the target's centre when only the node is given. */
  point?: Point;
  backendNodeId?: number;
  /** The element's accessible name, as the mod's read gave it; looked up when absent. */
  name?: string;
}

/** "Click · Send this email": the verb, then the name on one line, cut at LABEL_CHARS. */
export function stepLabel(verb: string, name: string | undefined): string {
  const flat = (name ?? "").replace(/\s+/g, " ").trim();
  if (!flat) return verb;
  const chars = [...flat];
  const cut = chars.length > LABEL_CHARS ? chars.slice(0, LABEL_CHARS - 1).join("").trimEnd() + "…" : flat;
  return `${verb} · ${cut}`;
}

type Send = (method: string, params?: object) => Promise<Record<string, unknown>>;

export class TabOverlay {
  /** The cursor's last spot per tab, so it glides from there after the page changes. */
  private readonly last = new Map<number, Point>();
  private readonly shownAt = new Map<number, number>();

  constructor(
    private readonly chrome: ChromeApi,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    private readonly source = SOURCE,
  ) {}

  /** Draws the step, waits out its glide, and says how long that was. */
  async cue(tabId: number, step: StepCue): Promise<{ waitMs: number }> {
    if (!this.source) return { waitMs: 0 };
    const send = this.sender(tabId);
    const target = step.backendNodeId === undefined ? undefined : await targetOf(send, step.backendNodeId, step.kind === "type");
    const point = step.point ?? target?.centre;
    const name = step.name ?? (step.backendNodeId === undefined ? undefined : await accessibleName(send, step.backendNodeId));
    const i18n = this.chrome.i18n;
    const cue = {
      kind: step.kind,
      ...(point && { point }),
      ...(target?.box && { box: target.box }),
      ...(this.last.has(tabId) && { from: this.last.get(tabId) }),
      label: stepLabel(i18n.getMessage(VERB_KEYS[step.kind]), name),
      title: i18n.getMessage("inUse"),
      stop: i18n.getMessage("overlayStop"),
    };
    const drawn = (await this.evaluate(send, `${this.source}\n;globalThis.${OVERLAY_GLOBAL}?.cue(${JSON.stringify(cue)})`)) as { waitMs?: unknown } | undefined;
    if (point) this.last.set(tabId, point);
    this.shownAt.set(tabId, Date.now());
    const waitMs = typeof drawn?.waitMs === "number" ? Math.max(0, Math.min(GLIDE_MAX_MS, drawn.waitMs)) : 0;
    if (waitMs > 0) await this.sleep(waitMs);
    return { waitMs };
  }

  /** Runs a capture with the overlay out of sight, then shows it again. */
  async hidden<T>(tabId: number, capture: () => Promise<T>): Promise<T> {
    if (!this.isShown(tabId)) return capture();
    const send = this.sender(tabId);
    await this.evaluate(send, `globalThis.${OVERLAY_GLOBAL}?.hide()`).catch(() => undefined);
    try {
      return await capture();
    } finally {
      await this.evaluate(send, `globalThis.${OVERLAY_GLOBAL}?.show()`).catch(() => undefined);
    }
  }

  /** Takes the overlay out of the page; called before the tab is detached. */
  async remove(tabId: number): Promise<void> {
    if (!this.shownAt.delete(tabId)) return;
    const removal = this.evaluate(this.sender(tabId), `globalThis.${OVERLAY_GLOBAL}?.remove()`).catch(() => undefined);
    await Promise.race([removal, this.sleep(REMOVE_WAIT_MS)]);
  }

  /** The tab closed. */
  forget(tabId: number): void {
    this.last.delete(tabId);
    this.shownAt.delete(tabId);
  }

  private isShown(tabId: number): boolean {
    return Date.now() - (this.shownAt.get(tabId) ?? -Infinity) < SHOWN_MS;
  }

  private sender(tabId: number): Send {
    return (method, params = {}) => this.chrome.debugger.sendCommand({ tabId }, method, params) as Promise<Record<string, unknown>>;
  }

  /** Evaluates in the extension's world of the top frame, the one the input listener lives in. */
  private async evaluate(send: Send, expression: string): Promise<unknown> {
    const tree = (await send("Page.getFrameTree")) as { frameTree?: { frame?: { id?: string } } };
    const frameId = tree.frameTree?.frame?.id;
    if (!frameId) throw new Error("no main frame");
    const world = (await send("Page.createIsolatedWorld", { frameId, worldName: INPUT_WORLD })) as { executionContextId?: number };
    const answer = (await send("Runtime.evaluate", { expression, contextId: world.executionContextId, returnByValue: true, awaitPromise: true })) as {
      result?: { value?: unknown };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    };
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text ?? "overlay failed");
    return answer.result?.value;
  }
}

/** The node's bounds and centre once in view; a field is scrolled to as focusing it would. */
async function targetOf(send: Send, backendNodeId: number, isField: boolean): Promise<{ box?: Box; centre?: Point } | undefined> {
  if (isField) await send("DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined);
  const got = (await send("DOM.getBoxModel", { backendNodeId }).catch(() => undefined)) as { model?: { border?: number[]; content?: number[] } } | undefined;
  const box = quadBox(got?.model?.border);
  const centre = quadCentre(got?.model?.content);
  return box || centre ? { ...(box && { box }), ...(centre && { centre }) } : undefined;
}

/** The node's own accessible name, or undefined. */
async function accessibleName(send: Send, backendNodeId: number): Promise<string | undefined> {
  const tree = (await send("Accessibility.getPartialAXTree", { backendNodeId, fetchRelatives: false }).catch(() => undefined)) as
    | { nodes?: { backendDOMNodeId?: number; name?: { value?: unknown } }[] }
    | undefined;
  const value = tree?.nodes?.find((node) => node.backendDOMNodeId === backendNodeId)?.name?.value;
  return typeof value === "string" && value.trim() ? value : undefined;
}
