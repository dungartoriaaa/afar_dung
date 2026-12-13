// Service worker entry. Everything else takes the chrome object as a
// parameter so it can be tested with a fake.
import type { ChromeApi } from "../chrome-api";
import { createBackground } from "./app";

declare const chrome: ChromeApi;

createBackground(chrome, navigator.userAgent).start();
