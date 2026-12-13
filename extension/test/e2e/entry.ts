// The service worker as the extension runs it, with its methods reachable
// from the end-to-end test (careful.e2e.mjs), which plays the native host.
import { createBackground } from "../../src/background/app";
import type { ChromeApi } from "../../src/chrome-api";

declare const chrome: ChromeApi;

const background = createBackground(chrome, navigator.userAgent);
background.start();
(globalThis as unknown as { afar: typeof background }).afar = background;
