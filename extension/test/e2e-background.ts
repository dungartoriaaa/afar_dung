// The service worker for the headless overlay test (overlay.e2e.mjs): the
// same background, reachable from the test as `afarTest`.
import { createBackground } from "../src/background/app";
import type { ChromeApi } from "../src/chrome-api";

declare const chrome: ChromeApi;

const worker = createBackground(chrome, navigator.userAgent);
worker.start();
(globalThis as Record<string, unknown>).afarTest = worker;
