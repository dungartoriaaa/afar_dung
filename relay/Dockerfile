# Build from the repository root.
FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY relay/package.json ./relay/
COPY web/package.json ./web/
COPY packages/protocol/package.json ./packages/protocol/
RUN node -p 'require("./package.json").packageManager' | xargs npm install --global \
    && pnpm install --filter @afar/relay --filter "@afar/web..." --frozen-lockfile
# The phone app the relay serves on its own address (src/app.ts).
COPY packages/protocol ./packages/protocol
COPY web ./web
RUN pnpm -C packages/protocol build && pnpm -C web build
WORKDIR /build/relay
COPY relay/src ./src
COPY relay/deploy ./deploy
COPY relay/wrangler.toml ./
RUN pnpm exec wrangler deploy --dry-run --outdir dist \
    && node -e "const wrangler = require('node:module').createRequire(require.resolve('wrangler/package.json')); require('node:fs').copyFileSync(wrangler('workerd').default, '/tmp/workerd')"

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=build --chmod=755 /tmp/workerd /usr/local/bin/workerd
COPY --from=build /build/relay/dist/index.js /build/relay/deploy/workerd.capnp ./
COPY --from=build /build/web/dist ./web
RUN mkdir data && chown 65532:65532 data
USER 65532:65532
# A relay of your own has no provider's day to stay inside and shares with
# nobody: no daily count (DAILY_REQUEST_BUDGET=0) and no per-computer share
# (ROOM_DAILY_BUDGET=0), so requests skip the meter. RELAY_ROOMS_PER_HOUR sets
# the rooms one address may make an hour (12, or 600 with RELAY_ACCESS_KEY).
ENV DAILY_REQUEST_BUDGET=0 ROOM_DAILY_BUDGET=0 ALLOWED_APP_ORIGINS="" TURN_MONTHLY_GB_STOP=800
VOLUME ["/app/data"]
EXPOSE 8080
ENTRYPOINT ["workerd", "serve", "--experimental", "workerd.capnp"]
