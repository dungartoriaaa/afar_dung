// Generates every Afar mark and icon from one geometry, so the favicon, the
// PWA icons and the brand files can never drift apart. Run after changing a
// number below: `pnpm --filter @afar/web icons`.
//
// The mark is a single-storey "a" on a 100-unit grid: a ring for the bowl and a
// rounded stem a hairline away from it. From across the room it is one "a";
// up close the stem stands apart, which is the idea: away from the desk, still
// part of the work. The favicon closes the hairline, since 16 px cannot hold it.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = (path, data) => {
  const file = resolve(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  console.log("wrote", path);
};

const COLORS = {
  ink: "#1c1b19",
  paper: "#f7f6f3",
  night: "#141413",
  nightInk: "#eceae5",
  teal: "#0e7c6f",
  tealNight: "#43c6b1",
};

/** Ring radius, stroke and gap; small sizes get a heavier stroke so they stay crisp. */
function geometry({ stroke = 11, radius = 23, gap = 1.6 } = {}) {
  const cx = 35;
  const cy = 50;
  const outer = radius + stroke / 2;
  const stemX = cx + outer + gap;
  return {
    ring: { cx, cy, r: radius, stroke },
    stem: { x: stemX, y: cy - outer, w: stroke, h: outer * 2, rx: stroke / 2 },
  };
}

function shapes(g, bowl, stem) {
  const { ring, stem: s } = g;
  return (
    `<circle cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" fill="none" stroke="${bowl}" stroke-width="${ring.stroke}"/>` +
    `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}" fill="${stem}"/>`
  );
}

/** The mark centred in its own 100-unit box. */
function markSvg(bowl, stem, g = geometry()) {
  const left = g.ring.cx - g.ring.r - g.ring.stroke / 2;
  const right = g.stem.x + g.stem.w;
  const dx = (100 - (right - left)) / 2 - left;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="Afar">` +
    `<g transform="translate(${dx.toFixed(2)} 0)">${shapes(g, bowl, stem)}</g></svg>\n`
  );
}

/** Full-bleed square icon; the mark fills `scale` of the side, inside the maskable safe circle. */
function iconSvg(bg, bowl, stem, { size = 1024, scale = 0.56, g = geometry() } = {}) {
  const left = g.ring.cx - g.ring.r - g.ring.stroke / 2;
  const right = g.stem.x + g.stem.w;
  const width = right - left;
  const k = (size * scale) / width;
  const tx = (size - width * k) / 2 - left * k;
  const ty = (size - 100 * k) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Afar">` +
    `<rect width="${size}" height="${size}" fill="${bg}"/>` +
    `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(4)})">${shapes(g, bowl, stem)}</g></svg>\n`
  );
}

/** Browser tab icon that follows the system theme; heavier stroke for 16 px. */
function faviconSvg() {
  const g = geometry({ stroke: 13, radius: 22, gap: 0 });
  const left = g.ring.cx - g.ring.r - g.ring.stroke / 2;
  const right = g.stem.x + g.stem.w;
  const dx = (100 - (right - left)) / 2 - left;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>` +
    `.b{stroke:${COLORS.ink}}.s{fill:${COLORS.teal}}` +
    `@media (prefers-color-scheme:dark){.b{stroke:${COLORS.nightInk}}.s{fill:${COLORS.tealNight}}}</style>` +
    `<g transform="translate(${dx.toFixed(2)} 0)">` +
    `<circle class="b" cx="${g.ring.cx}" cy="${g.ring.cy}" r="${g.ring.r}" fill="none" stroke-width="${g.ring.stroke}"/>` +
    `<rect class="s" x="${g.stem.x}" y="${g.stem.y}" width="${g.stem.w}" height="${g.stem.h}" rx="${g.stem.rx}"/></g></svg>\n`
  );
}

const png = (svg, width) => new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();

const appIcon = iconSvg(COLORS.night, COLORS.nightInk, COLORS.tealNight);
// Maskable icons keep the mark inside the central 80% circle Android may crop to.
const maskable = iconSvg(COLORS.night, COLORS.nightInk, COLORS.tealNight, { scale: 0.46 });

out("design/brand/afar-mark.svg", markSvg(COLORS.ink, COLORS.teal));
out("design/brand/afar-mark-reversed.svg", markSvg(COLORS.nightInk, COLORS.tealNight));
out("design/brand/afar-app-icon.svg", appIcon);
out("design/brand/afar-app-icon-light.svg", iconSvg(COLORS.paper, COLORS.ink, COLORS.teal));
out("design/brand/afar-favicon.svg", faviconSvg());
out("web/public/icon.svg", faviconSvg());
out("web/public/icon-192.png", png(appIcon, 192));
out("web/public/icon-512.png", png(appIcon, 512));
out("web/public/icon-maskable-512.png", png(maskable, 512));
out("web/public/apple-touch-icon.png", png(appIcon, 180));
