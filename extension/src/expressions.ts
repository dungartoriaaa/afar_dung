// The only page expressions the native host may run through Runtime.evaluate,
// matched by exact string (docs/chrome-link.md). The mod keeps the same
// strings: change both together.
export const PAGE_EXPRESSIONS = {
  pageText: 'document.body ? document.body.innerText : ""',
  scrollPosition: "({ x: window.scrollX, y: window.scrollY })",
  viewportSize: "({ width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio })",
} as const;

const FIXED: ReadonlySet<string> = new Set(Object.values(PAGE_EXPRESSIONS));

export function isFixedExpression(expression: unknown): boolean {
  return typeof expression === "string" && FIXED.has(expression);
}
