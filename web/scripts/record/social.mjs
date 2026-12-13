// The social images (docs/media/social/): real frames of clip A's decision moment, the phone
// and the server's terminal asking the same question, set beside one headline and one subline
// from the README. Frames are taken at device scale 2 and drawn down, so text stays sharp.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** The README's headline and the playbook's second subhead, shortened as the playbook recommends. */
const HEADLINE = "Control Claude Code from your phone.";
const SUBLINE = "No login, no VPN, end-to-end encrypted.";
const MARK = `<svg viewBox="0 0 100 100"><circle cx="43.7" cy="50" r="23" fill="none" stroke="#eceae5" stroke-width="11"/><rect x="73.8" y="21.5" width="11" height="57" rx="5.5" fill="#43c6b1"/></svg>`;

/**
 * Each size: where the text sits and where the two frames sit, in that image's pixels.
 * `term` and `phone` are the left, top and width of each frame; the phone is drawn over the terminal.
 */
const SIZES = [
  { name: "social-github.png", w: 1280, h: 640, text: { x: 72, y: 60, w: 540, size: 54, sub: 24, center: true }, term: [648, 196, 450], phone: [960, 44, 284], budget: 1_000_000 },
  { name: "social-x.png", w: 1600, h: 900, text: { x: 96, y: 80, w: 680, size: 68, sub: 30, center: true }, term: [812, 270, 580], phone: [1196, 64, 372] },
  { name: "social-fb-link.png", w: 1200, h: 630, text: { x: 64, y: 60, w: 520, size: 50, sub: 23, center: true }, term: [612, 196, 420], phone: [905, 40, 270] },
  { name: "social-producthunt.png", w: 1270, h: 760, text: { x: 76, y: 70, w: 540, size: 54, sub: 25, center: true }, term: [648, 238, 460], phone: [918, 56, 322] },
  { name: "social-fb-feed.png", w: 1080, h: 1350, text: { x: 80, y: 96, w: 900, size: 76, sub: 32 }, term: [64, 610, 620], phone: [600, 506, 412] },
];

function sheetHtml({ w, h, text, term, phone }, frames) {
  const [tx, ty, tw] = term;
  const [px, py, pw] = phone;
  const glowX = px + pw / 2;
  const glowY = py + pw;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Geist"; src: url("/__stage/geist.woff2") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; background: #141413; }
body { position: relative; font-family: "Geist", sans-serif; -webkit-font-smoothing: antialiased; }
.glow { position: absolute; inset: 0; background: radial-gradient(${Math.round(pw * 2.2)}px ${Math.round(pw * 2.2)}px at ${glowX}px ${glowY}px, rgb(67 198 177 / 0.10), transparent 70%); }
.text { position: absolute; left: ${text.x}px; top: ${text.y}px; width: ${text.w}px; ${text.center ? `bottom: ${text.y}px; display: flex; flex-direction: column; justify-content: center;` : ""} }
.brand { display: flex; align-items: center; gap: ${Math.round(text.size * 0.22)}px; color: #eceae5; font-weight: 600; font-size: ${Math.round(text.size * 0.46)}px; letter-spacing: -0.01em; margin-bottom: ${Math.round(text.size * 0.9)}px; }
.brand svg { width: ${Math.round(text.size * 0.78)}px; height: ${Math.round(text.size * 0.78)}px; }
h1 { margin: 0; color: #eceae5; font-weight: 650; font-size: ${text.size}px; line-height: 1.06; letter-spacing: -0.025em; text-wrap: balance; }
p { margin: ${Math.round(text.size * 0.42)}px 0 0; color: #9a978f; font-weight: 450; font-size: ${text.sub}px; line-height: 1.35; }
img { position: absolute; display: block; }
.term { left: ${tx}px; top: ${ty}px; width: ${tw}px; filter: drop-shadow(0 24px 40px rgb(0 0 0 / 0.55)); }
.phone { left: ${px}px; top: ${py}px; width: ${pw}px; filter: drop-shadow(0 30px 50px rgb(0 0 0 / 0.7)); }
</style></head><body>
<div class="glow"></div>
<div class="text"><div class="brand">${MARK}Afar</div><h1>${HEADLINE}</h1><p>${SUBLINE}</p></div>
<img class="term" src="${frames.term}" alt="">
<img class="phone" src="${frames.phone}" alt="">
</body></html>`;
}

/** Takes the frames from the open stage (record-demo.mjs `stills`), then renders every size. */
export async function renderSocial({ page, base, out, tmp }) {
  // Frames without the stage's own backdrop, so their rounded corners stay transparent.
  await page.evaluate(() => {
    // The terminal's working line goes, so its first line is not cut by the title bar.
    window.stage.term.work(false);
    document.body.style.background = "transparent";
    document.documentElement.style.background = "transparent";
    document.getElementById("glow").style.display = "none";
    window.stage.caption("");
  });
  await new Promise(done => setTimeout(done, 400));
  const termFile = join(tmp, "term.png");
  const phoneFile = join(tmp, "phone.png");
  await page.locator(".device.window").screenshot({ path: termFile, omitBackground: true });
  await page.locator(".device.phone").screenshot({ path: phoneFile, omitBackground: true });
  const asData = file => `data:image/png;base64,${readFileSync(file).toString("base64")}`;
  const frames = { term: asData(termFile), phone: asData(phoneFile) };

  // In the stage's own context, so the fonts come from the same route; drawn at 2x, saved at 1x.
  const sheet = await page.context().newPage();
  for (const size of SIZES) {
    await sheet.setViewportSize({ width: size.w, height: size.h });
    await sheet.goto(`${base}/__stage/`);
    await sheet.setContent(sheetHtml(size, frames));
    await sheet.evaluate(() => document.fonts.ready);
    await sheet.waitForTimeout(200);
    const raw = join(tmp, size.name);
    await sheet.screenshot({ path: raw, scale: "css" });
    // A palette PNG when the full-colour one is heavy: GitHub takes at most 1 MB.
    const file = join(out, size.name);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-compression_level", "9", file]);
    if (statSync(file).size > (size.budget ?? 1_000_000)) {
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-vf", "split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=sierra2_4a", "-compression_level", "9", file]);
    }
    console.log(`  ${size.name}: ${size.w}x${size.h}, ${Math.round(statSync(file).size / 1024)} KB`);
  }
  await sheet.close();
}
