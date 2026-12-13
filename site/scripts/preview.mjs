// Builds the site and serves it the way GitHub Pages does, under /afar/.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { BASE } from "../src/config.mjs";
import { build } from "./build.mjs";

const DIST = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "dist");
const PORT = Number(process.env.PORT ?? 4321);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2",
};

await build(DIST);
createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  if (!path.startsWith(`${BASE}/`)) {
    response.writeHead(302, { location: `${BASE}/` }).end();
    return;
  }
  const asked = join(DIST, normalize(path.slice(BASE.length)));
  const file = path.endsWith("/") ? join(asked, "index.html") : asked;
  const isFound = file.startsWith(DIST) && existsSync(file) && statSync(file).isFile();
  const served = isFound ? file : join(DIST, "404.html");
  response.writeHead(isFound ? 200 : 404, { "content-type": TYPES[extname(served)] ?? "application/octet-stream" });
  createReadStream(served).pipe(response);
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}${BASE}/`));
