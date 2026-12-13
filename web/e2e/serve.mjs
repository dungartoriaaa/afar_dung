import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

/** Serve only files in the selected build. Client-side session routes share the app shell. */
export async function serve(dist) {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = new Map();
  // A rebuild during a long sweep must not mix an old asset manifest with a new app shell.
  await Promise.all(entries.filter(entry => entry.isFile()).map(async entry => {
    const file = join(entry.parentPath, entry.name);
    files.set("/" + relative(dist, file).split(sep).join("/"), {
      body: await readFile(file),
      type: types[extname(file)] ?? "application/octet-stream",
    });
  }));
  if (!files.has("/index.html")) throw new Error("Build the web app before running the browser suite");

  const server = createServer((request, response) => {
    try {
      if (!request.url.startsWith("/") || request.url.startsWith("//")) {
        response.writeHead(403).end();
        return;
      }
      const { pathname } = new URL(request.url, "http://127.0.0.1");
      const file = files.get(pathname === "/" ? "/index.html" : pathname)
        ?? (request.headers.accept?.includes("text/html") ? files.get("/index.html") : undefined);
      if (!file) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "content-type": file.type }).end(file.body);
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    assets: [...files.keys()].filter(path => /^\/assets\/.+\.(?:js|css)$/.test(path)).sort(),
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}
