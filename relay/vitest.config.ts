import { cloudflareTest } from "@cloudflare/vitest-pool-workers"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [cloudflareTest({
    main: "./src/index.ts",
    miniflare: {
      compatibilityDate: "2026-08-15",
      durableObjects: {
        ROOMS: { className: "Room", useSQLite: true },
        BUDGET: { className: "Budget", useSQLite: true }
      },
      bindings: {
        DAILY_REQUEST_BUDGET: "80000",
        ROOM_DAILY_BUDGET: "24000",
        ALLOWED_APP_ORIGINS: "https://phone.example, https://second.example",
        TURN_ACCOUNT_ID: "test-account",
        TURN_ANALYTICS_API_TOKEN: "test-analytics",
        TURN_KEY_ID: "test-key",
        TURN_KEY_API_TOKEN: "test-credentials"
      }
    }
  })],
  test: { include: ["src/**/*.test.ts"], fileParallelism: false, globalSetup: ["./scripts/home-relay.setup.mjs"] }
})
