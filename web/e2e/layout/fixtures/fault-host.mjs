import { createServer } from "node:http";

// Service-worker requests bypass page routes. Give this case an isolated origin whose failure
// modes change without interrupting another suite's build server.
export async function restartableHost(origin, latency = 0) {
  let failure;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return res.writeHead(400).end();
    const asset = url.pathname.startsWith("/assets/") || url.pathname === "/sw.js";
    if (failure === "chunk" && /\/assets\/Desktop-[^/]+\.js$/.test(url.pathname)) return res.writeHead(404).end();
    if (failure === "down") return req.socket.destroy();
    if (!asset) {
      if (failure === "hang") return;
      if (failure === "502") return res.writeHead(502).end("Bad Gateway");
      if (failure === "503" || failure === "200") {
        return res.writeHead(Number(failure), { "content-type": "application/json" }).end(failure === "503" ? '{"error":"relay starting"}' : '{"ok":false}');
      }
    }
    try {
      if (latency) await new Promise(resolve => setTimeout(resolve, latency));
      const upstream = await fetch(url, { headers: { accept: req.headers.accept ?? "*/*" } });
      const body = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, {
        "content-type": upstream.headers.get("content-type") ?? "text/plain",
        "content-length": body.length,
        "cache-control": "no-cache",
      });
      res.end(body);
    } catch {
      res.writeHead(500).end();
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    fail(mode) { failure = mode; },
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }),
  };
}
