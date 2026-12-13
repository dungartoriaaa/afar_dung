// Claude's cursor and the "Claude is using this tab" frame, drawn over a page
// Claude acts in (docs/chrome-link.md, "Cursor and frame"). The extension
// evaluates this bundle in its isolated world (user-input.ts), never as the
// page's script, so the page cannot see or call it. Everything sits in a
// closed shadow root on one host element outside <body>: no pointer events
// but the Stop pill's, hidden from assistive tech, no layout of its own, and
// styled by an adopted stylesheet, which a page's CSP does not block.
import { INPUT_BINDING, OVERLAY_GLOBAL, STOP_PAYLOAD } from "../background/user-input";
import { type Box, caretBox, chipOffset, covers, GLIDE_EASING, glideMs, type Point } from "./geometry";

export type CueKind = "click" | "type" | "hover" | "key" | "scroll";

export interface Cue {
  kind: CueKind;
  /** Where the input will land; none for a key press. */
  point?: Point;
  /** The target's bounds, for its outline and the typing caret. */
  box?: Box;
  /** The cursor's last spot, kept by the extension across page loads. */
  from?: Point;
  label: string;
  title: string;
  stop: string;
}

export interface Overlay {
  /** Draws the step and says how long its glide lasts, 0 when it jumps or nobody can see the tab. */
  cue(cue: Cue): { waitMs: number };
  owns(event: Event): boolean;
  hide(): Promise<void>;
  show(): void;
  remove(): void;
}

/** Without a step for this long the frame fades out and the overlay leaves the page. */
export const FADE_AFTER_MS = 8_000;
const FADE_MS = 600;
const OUTLINE_MS = 1_200;
const ACCENT = "#43c6b1";

const STYLE = `
:host { all: initial !important; position: fixed !important; inset: 0 !important; display: block !important;
  z-index: 2147483647 !important; pointer-events: none !important; contain: strict !important; }
.root { position: absolute; inset: 0; opacity: 1; transition: opacity ${FADE_MS}ms ease;
  font: 500 12px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0; }
.root.out { opacity: 0; }
.root.hidden { visibility: hidden; }
.frame { position: absolute; inset: 0; border: 2px solid rgba(67, 198, 177, 0.85);
  box-shadow: inset 0 0 14px rgba(67, 198, 177, 0.35), inset 0 0 2px rgba(67, 198, 177, 0.6); }
.pill { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px;
  padding: 4px 4px 4px 10px; border-radius: 999px; background: rgba(12, 24, 22, 0.9); color: #e9fbf7; white-space: nowrap;
  box-shadow: 0 0 0 1px rgba(67, 198, 177, 0.55), 0 4px 14px rgba(0, 0, 0, 0.28); pointer-events: auto; transition: opacity 150ms; }
.root.out .pill, .pill.aside { pointer-events: none; }
.pill.aside { opacity: 0.3; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: ${ACCENT}; box-shadow: 0 0 6px ${ACCENT}; }
.stop { all: unset; cursor: pointer; padding: 3px 10px; border-radius: 999px; background: ${ACCENT}; color: #04261f; font-weight: 600; }
.stop:hover { background: #64d8c6; }
.outline { position: absolute; border-radius: 6px; opacity: 0; transition: opacity 160ms;
  box-shadow: 0 0 0 2px rgba(67, 198, 177, 0.95), 0 0 0 6px rgba(67, 198, 177, 0.22); }
.outline.on { opacity: 1; }
.ripple { position: absolute; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%;
  border: 2px solid ${ACCENT}; background: rgba(67, 198, 177, 0.18); opacity: 0; }
.caret { position: absolute; border-radius: 1px; background: ${ACCENT}; opacity: 0; }
.cursor { position: absolute; left: 0; top: 0; will-change: transform; }
.cursor svg { display: block; width: 22px; height: 22px; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4)); }
.chip { position: absolute; padding: 3px 8px; border-radius: 6px; background: ${ACCENT}; color: #04261f; font-weight: 600;
  white-space: nowrap; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25); }
.chip:empty { display: none; }
`;

/** A pointer arrow, tip at 0,0. */
const ARROW = "M1.5 1.5 L1.5 17 L6 12.8 L9.2 19.8 L12.2 18.5 L9.1 11.6 L15 11.6 Z";

function createOverlay(): Overlay {
  const doc = document;
  const svgNs = "http://www.w3.org/2000/svg";
  let host: HTMLElement | null = null;
  let parts: ReturnType<typeof build> | null = null;
  let at: Point | null = null;
  let glide: Animation | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | undefined;
  let outlineTimer: ReturnType<typeof setTimeout> | undefined;

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: Node): HTMLElementTagNameMap[K] {
    const node = doc.createElement(tag);
    node.className = className;
    parent.appendChild(node);
    return node;
  }

  function build(root: ShadowRoot) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    const box = el("div", "root", root);
    el("div", "frame", box);
    const pill = el("div", "pill", box);
    el("span", "dot", pill);
    const title = el("span", "title", pill);
    const stop = el("button", "stop", pill);
    stop.type = "button";
    stop.tabIndex = -1;
    // No focus moves in the page, and the press reaches none of its listeners.
    stop.addEventListener("pointerdown", (event) => event.preventDefault());
    stop.addEventListener("mousedown", (event) => event.preventDefault());
    stop.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!event.isTrusted) return;
      const tell = (globalThis as Record<string, unknown>)[INPUT_BINDING];
      if (typeof tell === "function") tell(STOP_PAYLOAD);
    });
    const outline = el("div", "outline", box);
    const caret = el("div", "caret", box);
    const ripple = el("div", "ripple", box);
    const cursor = el("div", "cursor", box);
    const svg = doc.createElementNS(svgNs, "svg");
    svg.setAttribute("viewBox", "0 0 22 22");
    const path = doc.createElementNS(svgNs, "path");
    path.setAttribute("d", ARROW);
    path.setAttribute("fill", ACCENT);
    path.setAttribute("stroke", "#ffffff");
    path.setAttribute("stroke-width", "1.4");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    cursor.appendChild(svg);
    const chip = el("span", "chip", cursor);
    return { box, pill, title, stop, outline, caret, ripple, cursor, chip };
  }

  /** The host in the page, made once and put back after a fade took it out. */
  function mount(): NonNullable<typeof parts> {
    if (!host) {
      host = doc.createElement("afar-overlay");
      host.setAttribute("aria-hidden", "true");
      parts = build(host.attachShadow({ mode: "closed" }));
    }
    if (!host.isConnected) doc.documentElement.appendChild(host);
    return parts!;
  }

  function place(node: HTMLElement, box: Box): void {
    node.style.left = `${box.x}px`;
    node.style.top = `${box.y}px`;
    node.style.width = `${box.width}px`;
    node.style.height = `${box.height}px`;
  }

  function translate(point: Point): string {
    return `translate(${point.x}px, ${point.y}px)`;
  }

  function viewport() {
    return { width: doc.documentElement.clientWidth || innerWidth, height: doc.documentElement.clientHeight || innerHeight };
  }

  /** The frame stays while steps come; after FADE_AFTER_MS without one it fades and the host leaves the page. */
  function keepShown(p: NonNullable<typeof parts>): void {
    clearTimeout(fadeTimer);
    p.box.classList.remove("out");
    fadeTimer = setTimeout(() => {
      p.box.classList.add("out");
      fadeTimer = setTimeout(() => host?.remove(), FADE_MS + 50);
    }, FADE_AFTER_MS);
  }

  function cue(step: Cue): { waitMs: number } {
    const p = mount();
    p.title.textContent = step.title;
    p.stop.textContent = step.stop;
    p.chip.textContent = step.label;
    keepShown(p);
    const size = viewport();
    const to = step.point ?? at ?? { x: size.width / 2, y: size.height / 2 };
    const from = at ?? step.from ?? { x: size.width / 2, y: size.height * 0.6 };
    const isReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isSeen = doc.visibilityState === "visible";
    const duration = step.point ? glideMs(from, to, isReduced) : 0;
    at = to;

    glide?.cancel();
    p.cursor.style.transform = translate(to);
    if (duration > 0) glide = p.cursor.animate([{ transform: translate(from) }, { transform: translate(to) }], { duration, easing: GLIDE_EASING });
    const offset = chipOffset(to, { width: p.chip.offsetWidth, height: p.chip.offsetHeight }, size);
    p.chip.style.left = `${offset.x}px`;
    p.chip.style.top = `${offset.y}px`;

    // Claude's own press must reach the page, never the pill above it.
    p.pill.classList.toggle("aside", !!step.point && covers(p.pill.getBoundingClientRect(), step.point));

    clearTimeout(outlineTimer);
    p.outline.classList.toggle("on", !!step.box);
    if (step.box) {
      place(p.outline, { x: step.box.x - 3, y: step.box.y - 3, width: step.box.width + 6, height: step.box.height + 6 });
      outlineTimer = setTimeout(() => p.outline.classList.remove("on"), duration + OUTLINE_MS);
    }
    if (step.kind === "click" && step.point) {
      p.ripple.style.left = `${step.point.x}px`;
      p.ripple.style.top = `${step.point.y}px`;
      p.ripple.animate(
        [
          { transform: "scale(0.4)", opacity: 0.95 },
          { transform: "scale(2)", opacity: 0 },
        ],
        { duration: 460, delay: duration, easing: "ease-out" },
      );
    }
    if (step.kind === "type" && step.box) {
      place(p.caret, caretBox(step.box));
      p.caret.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }, { opacity: 0 }], { duration: 900, delay: duration });
    }
    return { waitMs: isSeen ? duration : 0 };
  }

  return {
    cue,
    owns: (event) => host !== null && event.target === host,
    /** Out of sight for a screenshot: a frame is drawn first when the tab can draw one. */
    hide: () => {
      parts?.box.classList.add("hidden");
      return new Promise<void>((resolve) => {
        setTimeout(resolve, 60);
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
    },
    show: () => parts?.box.classList.remove("hidden"),
    remove: () => {
      clearTimeout(fadeTimer);
      clearTimeout(outlineTimer);
      host?.remove();
      host = null;
      parts = null;
      delete (globalThis as Record<string, unknown>)[OVERLAY_GLOBAL];
    },
  };
}

const scope = globalThis as Record<string, unknown>;
// Evaluated before every cue: the first one in a document makes the overlay.
if (!scope[OVERLAY_GLOBAL] && document.documentElement instanceof HTMLElement) scope[OVERLAY_GLOBAL] = createOverlay();
