import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

import { appInfoFile, BUILD_NOTICE, buildInfo } from "./build/build-info.mjs";
import { pagesHeaders, SECURITY_HEADERS } from "./build/headers";
import { precompress } from "./build/precompress.mjs";
import { serviceWorker } from "./build/service-worker";

const { version, build } = buildInfo();

export default defineConfig({
  plugins: [solid(), serviceWorker(), pagesHeaders(), appInfoFile({ version, build }), precompress()],
  define: { __AFAR_VERSION__: JSON.stringify(version), __AFAR_BUILD__: JSON.stringify(build) },
  build: {
    target: "es2022",
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    rolldownOptions: { output: { postBanner: BUILD_NOTICE } },
  },
  server: {
    port: 5174,
    strictPort: true,
    host: "127.0.0.1",
    // In development the phone app reaches the local relay through this
    // proxy, so it works without CORS; production relays allow the app origin.
    proxy: { "/v1": { target: "http://127.0.0.1:8787", ws: true } },
  },
  // `pnpm --filter @afar/web preview` serves the production build with the same headers as Pages.
  preview: { port: 5175, strictPort: true, host: "127.0.0.1", headers: SECURITY_HEADERS },
});
