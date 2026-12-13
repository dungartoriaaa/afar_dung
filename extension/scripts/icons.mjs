// Renders the app icon (design/brand/afar-app-icon.svg, made by
// web/scripts/icons.mjs) to the PNG sizes Chrome wants. Run after the brand
// icon changes: `pnpm --filter @afar/extension icons`.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const here = dirname(fileURLToPath(import.meta.url));
const svg = readFileSync(resolve(here, "../../design/brand/afar-app-icon.svg"), "utf8");

for (const size of [16, 32, 48, 128]) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(resolve(here, `../icons/icon-${size}.png`), png);
  console.log(`wrote extension/icons/icon-${size}.png`);
}
