import { defineConfig } from "vitest/config";

// Plain Node, without the app's build plugins.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "build/**/*.test.ts"],
    environment: "node",
    setupFiles: ["./src/test-setup.ts"],
    css: { include: [/new-session\.css\?raw$/] },
  },
});
