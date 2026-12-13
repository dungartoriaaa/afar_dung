import type { Plugin } from "vite";

// Security headers for the phone app, in one place: `vite preview` serves them
// so a production build can be checked locally, and the build writes them to
// `_headers` for Cloudflare Pages. The relay's address comes from each pairing
// QR (self-hosted relays included), so connections allow any HTTPS host;
// everything the relay carries is end-to-end encrypted.
const CONTENT_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https: wss:",
  "worker-src 'self'",
  "manifest-src 'self'",
  // A PDF of the session's project opens in the browser's own viewer, from a blob the app made (Files panel).
  "frame-src blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

export const SECURITY_HEADERS: Record<string, string> = {
  // frame-ancestors works only as a header; the meta copy below leaves it out.
  "Content-Security-Policy": [...CONTENT_POLICY, "frame-ancestors 'none'"].join("; "),
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Opener-Policy": "same-origin",
  // The camera for this page alone: Scan reads the pairing QR in the app itself,
  // so the keys land in the browser or Home Screen app the person will use.
  // The microphone too, for voice typing: what it records goes to the person's own computer.
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
  "Strict-Transport-Security": "max-age=31536000",
};

const PAGES_RULES = [
  ["/*", SECURITY_HEADERS],
  // Built assets carry a content hash; the worker must always be fresh.
  ["/assets/*", { "Cache-Control": "public, max-age=31536000, immutable" }],
  ["/sw.js", { "Cache-Control": "no-cache" }],
] as const;

export function pagesHeaders(): Plugin {
  return {
    name: "afar-pages-headers",
    apply: "build",
    // The same policy as a meta tag, so a build served by a host that ignores
    // `_headers` still keeps script and markup injection out.
    transformIndexHtml() {
      return [{
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_POLICY.join("; ") },
        injectTo: "head-prepend",
      }];
    },
    generateBundle() {
      const source = PAGES_RULES.map(
        ([path, headers]) => `${path}\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`).join("\n")}`,
      ).join("\n\n");
      this.emitFile({ type: "asset", fileName: "_headers", source: `${source}\n` });
    },
  };
}
