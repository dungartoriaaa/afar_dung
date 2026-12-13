using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  # workerd supplies the TCP peer in request.cf.clientIp. Only Cloudflare's
  # edge may supply CF-Connecting-IP, so strip it from direct HTTP requests.
  sockets = [(name = "http", address = "*:8080", http = (
    injectRequestHeaders = [(name = "CF-Connecting-IP")],
  ), service = "relay")],
  services = [
    (name = "relay", worker = (
      compatibilityDate = "2026-11-17",
      modules = [(name = "index.js", esModule = embed "index.js")],
      durableObjectNamespaces = [
        (className = "Room", uniqueKey = "afar-room-v1", enableSql = true),
        (className = "Budget", uniqueKey = "afar-budget-v1", enableSql = true),
      ],
      durableObjectStorage = (localDisk = "state"),
      bindings = [
        (name = "ROOMS", durableObjectNamespace = "Room"),
        (name = "BUDGET", durableObjectNamespace = "Budget"),
        (name = "ALLOWED_APP_ORIGINS", fromEnvironment = "ALLOWED_APP_ORIGINS"),
        (name = "DAILY_REQUEST_BUDGET", fromEnvironment = "DAILY_REQUEST_BUDGET"),
        (name = "ROOM_DAILY_BUDGET", fromEnvironment = "ROOM_DAILY_BUDGET"),
        (name = "TURN_MONTHLY_GB_STOP", fromEnvironment = "TURN_MONTHLY_GB_STOP"),
        # Unset by default: `docker run -e RELAY_ACCESS_KEY=...` locks room creation (docs/deploy.md).
        (name = "RELAY_ACCESS_KEY", fromEnvironment = "RELAY_ACCESS_KEY"),
        # Unset: 12 rooms an hour per address, 600 with the key; 0 is no limit.
        (name = "RELAY_ROOMS_PER_HOUR", fromEnvironment = "RELAY_ROOMS_PER_HOUR"),
        (name = "ASSETS", service = "app"),
      ],
    )),
    (name = "state", disk = (path = "data", writable = true)),
    # The phone app, served by the relay on its own address (src/app.ts): read
    # only, and only the files the Worker asks for by name.
    (name = "app", disk = (path = "web")),
  ],
);
