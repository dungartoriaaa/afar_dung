/** The comment that leads every script the build emits. */
export const BUILD_NOTICE: string;

/** The app's version from web/package.json, and the seven-character commit it was built from, or "dev". */
export function buildInfo(): { version: string; build: string };

/** A Vite plugin that writes app.json, `{ version, build }`, into the build. */
export function appInfoFile(info: { version: string; build: string }): import("vite").Plugin;
