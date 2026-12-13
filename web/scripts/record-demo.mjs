// Records the README's launch media from the phone app's demo
// scenes (`/?demo&scene=<name>&clean`): the real app in a drawn phone frame on a stage
// (web/scripts/record/stage.html) beside a drawn computer, recorded headless and cut, never sped up.
//
// To record again after a UI change:
//   1. pnpm -C web build && pnpm -C web preview        (serves the build on http://127.0.0.1:5175)
//   2. Playwright is not a dependency of this repo. In a scratch folder outside it run
//        npm i playwright@1.65.2 && npx playwright install chromium
//   3. From that folder, with ffmpeg on PATH:
//        node <repo>/web/scripts/record-demo.mjs [--base http://127.0.0.1:5175] [--commit-mp4] [clip ...]
//      Clips: hero-wide hero-tall approve home chrome setup images settings, and `stills` for the
//      social frames. No names records every clip. The browser is headless: nothing opens on screen.
//      MP4 masters go to a folder outside the repository (printed at the end) unless --commit-mp4.
//   4. Look at every output (extract frames with ffmpeg) before committing it.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CLIPS } from "./record/clips.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const OUT = join(ROOT, "docs/media");
const STAGE_FILES = {
  "/__stage/": join(HERE, "record/stage.html"),
  "/__stage/stage.js": join(HERE, "record/stage.js"),
  "/__stage/geist.woff2": join(ROOT, "web/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"),
  "/__stage/geist-mono.woff2": join(ROOT, "web/node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2"),
};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".woff2": "font/woff2", ".png": "image/png" };

/** Stage size and device scale per format. */
export const FORMATS = {
  W: { size: { width: 1200, height: 800 }, scale: 1.5 },
  T: { size: { width: 430, height: 930 }, scale: 2 },
};
const VIDEO_FPS = 30;
const MB = 1_000_000;

const args = process.argv.slice(2);
const flag = name => {
  const at = args.indexOf(name);
  return at >= 0 ? (args.splice(at, 1), true) : false;
};
const option = name => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
};
const BASE = option("--base") ?? "http://127.0.0.1:5175";
const COMMIT_MP4 = flag("--commit-mp4");
const MASTERS = COMMIT_MP4 ? OUT : resolve(option("--masters") ?? join(tmpdir(), "afar-media-masters"));
/** Keeps each clip's lossless master there, to try encoder settings without recording again. */
const KEEP = option("--keep");
// Resolved from the folder this runs in, where Playwright was installed.
const { chromium } = createRequire(pathToFileURL(join(process.cwd(), "noop.js")))("playwright");
const CAPTIONS = JSON.parse(readFileSync(join(OUT, option("--captions") ?? "captions.en.json"), "utf8"));

const wait = ms => new Promise(done => setTimeout(done, ms));
const ease = x => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

/**
 * Collects the stage's screencast frames with their times. JPEG keeps a 2.2 megapixel
 * stage at full rate; an unchanged block decodes to the same pixels in every frame,
 * so the animated outputs still compress across frames.
 */
class Recorder {
  frames = [];
  cuts = [];
  /** Clip seconds where the whole stage moves (camera, focus, end card), which the animated images show at a lower rate. */
  motion = [];

  constructor(cdp, size) {
    this.cdp = cdp;
    this.size = size;
    cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
      this.frames.push({ t: Date.now(), data: Buffer.from(data, "base64") });
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
  }

  async start() {
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: this.size.width, maxHeight: this.size.height, everyNthFrame: 1 });
    await wait(400);
    this.begin = Date.now();
  }

  async stop() {
    this.end = Date.now();
    await this.cdp.send("Page.stopScreencast");
  }

  /** Seconds of the clip so far: the time recorded, cut waits left out. */
  elapsed() {
    const cut = this.cuts.reduce((sum, c) => sum + (c.to - c.from), 0);
    return (Date.now() - this.begin - cut) / 1000;
  }

  /** Holds until the clip reaches `seconds`, so every beat starts where the storyboard puts it. */
  async at(seconds) {
    const left = seconds - this.elapsed();
    if (left < -0.25) console.warn(`  beat at ${seconds}s started ${(-left).toFixed(2)}s late`);
    if (left > 0) await wait(left * 1000);
  }

  /** Marks the next `ms` as whole-stage motion. */
  moves(ms) {
    const from = this.elapsed();
    this.motion.push([from, from + ms / 1000]);
  }

  /** Runs `step` and leaves what it showed out of the media: a jump cut over a wait. */
  async cut(step) {
    const from = Date.now();
    await step();
    this.cuts.push({ from, to: Date.now() });
  }

  frameAt(t) {
    let found = this.frames[0];
    for (const frame of this.frames) {
      if (frame.t > t) break;
      found = frame;
    }
    return found;
  }

  /** The frames shown at each tick of `fps`, cut waits left out. */
  timeline(fps) {
    const ticks = [];
    for (let t = this.begin; t <= this.end; t += 1000 / fps) {
      const cut = this.cuts.find(c => t >= c.from && t < c.to);
      if (cut) t = cut.to;
      ticks.push(this.frameAt(t));
    }
    return ticks;
  }
}

/** Touches through the DevTools protocol, at a person's speed, each drawn as a ring on the stage. */
class Finger {
  constructor(cdp, page) {
    this.cdp = cdp;
    this.page = page;
  }

  touch(type, points) {
    const touchPoints = points.map((p, id) => ({ x: p.x, y: p.y, id, radiusX: 12, radiusY: 12, force: 1 }));
    return this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  }

  /** Where `selector` (with `text`, if given) is drawn in the phone app now, waiting for it to show. */
  async at(selector, { x = 0.5, y = 0.5, text } = {}) {
    for (let tries = 0; tries < 150; tries++) {
      const point = await this.page.evaluate(([s, fx, fy, t]) => window.stage.point(s, fx, fy, t), [selector, x, y, text]);
      if (point) return point;
      await wait(40);
    }
    throw new Error(`Not on the phone: ${selector}${text ? ` "${text}"` : ""}`);
  }

  async tap(selector, { hold = 110, fill = 0, ...where } = {}) {
    const p = selector.x === undefined ? await this.at(selector, where) : selector;
    await this.page.evaluate(([x, y, h, f]) => window.stage.tap(x, y, h, f), [p.x, p.y, hold, fill]);
    await this.touch("touchStart", [p]);
    await wait(hold);
    await this.touch("touchEnd", []);
  }

  async doubleTap(p) {
    await this.tap(p, { hold: 70 });
    await wait(110);
    await this.tap(p, { hold: 70 });
  }

  async swipe(from, to, ms) {
    await this.page.evaluate(([f, t, d]) => window.stage.swipe(f, t, d), [from, to, ms]);
    await this.touch("touchStart", [from]);
    const steps = Math.round(ms / 16);
    for (let i = 1; i <= steps; i++) {
      const k = ease(i / steps);
      await this.touch("touchMove", [{ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }]);
      await wait(16);
    }
    await wait(60);
    await this.touch("touchEnd", []);
  }

  async pinch(center, start, end, ms) {
    await this.page.evaluate(([c, a, b, d]) => {
      const off = k => ({ x: c.x - k * 0.36, y: c.y - k * 0.36 });
      const on = k => ({ x: c.x + k * 0.36, y: c.y + k * 0.36 });
      window.stage.swipe(off(a), off(b), d);
      window.stage.swipe(on(a), on(b), d);
    }, [center, start, end, ms]);
    const pair = d => [{ x: center.x - d * 0.36, y: center.y - d * 0.36 }, { x: center.x + d * 0.36, y: center.y + d * 0.36 }];
    await this.touch("touchStart", pair(start));
    const steps = Math.round(ms / 16);
    for (let i = 1; i <= steps; i++) {
      await this.touch("touchMove", pair(start + (end - start) * ease(i / steps)));
      await wait(16);
    }
    await wait(120);
    await this.touch("touchEnd", []);
  }
}

/**
 * Serves the stage from this folder on the app's origin, and lets the app be framed by
 * it: the preview's `frame-ancestors 'none'` is dropped here only, never in the app.
 */
async function serveStage(context, extra = {}) {
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    const file = url.origin === new URL(BASE).origin ? STAGE_FILES[url.pathname] ?? extra[url.pathname] : undefined;
    if (file) {
      return route.fulfill({ body: readFileSync(file), contentType: TYPES[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream" });
    }
    if (extra.handle && (await extra.handle(route, url))) return;
    const response = await route.fetch();
    const headers = { ...response.headers() };
    delete headers["x-frame-options"];
    if (headers["content-security-policy"]) {
      headers["content-security-policy"] = headers["content-security-policy"].split(";").filter(part => !part.includes("frame-ancestors")).join(";");
    }
    await route.fulfill({ response, headers });
  });
}

/** One ffmpeg run, quiet unless it fails. */
const ffmpeg = argv => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...argv], { stdio: ["ignore", "inherit", "inherit"] });

/** A rounded-corner mask the size of an output, for the WebP's transparent corners. */
async function cornerMask(browser, width, height, radius, file) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<body style="margin:0;background:transparent"><div style="width:${width}px;height:${height}px;border-radius:${radius}px;background:#fff"></div></body>`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}

/**
 * Writes one clip's outputs from its frames: the frames at 30 fps with the last 0.4 s
 * cross-faded into frame 0 (the loop seam), then each format scaled from that master.
 */
async function render(browser, clip, rec) {
  const dir = mkdtempSync(join(tmpdir(), `afar-${clip.name}-`));
  try {
    const ticks = rec.timeline(VIDEO_FPS);
    const files = new Map();
    const lines = ["ffconcat version 1.0"];
    let i = 0;
    while (i < ticks.length) {
      let run = 1;
      while (i + run < ticks.length && ticks[i + run] === ticks[i]) run++;
      if (!files.has(ticks[i])) {
        const file = `f${String(files.size).padStart(5, "0")}.jpg`;
        writeFileSync(join(dir, file), ticks[i].data);
        files.set(ticks[i], file);
      }
      lines.push(`file '${files.get(ticks[i])}'`, `duration ${(run / VIDEO_FPS).toFixed(4)}`);
      i += run;
    }
    lines.push(`file '${files.get(ticks.at(-1))}'`);
    writeFileSync(join(dir, "list.txt"), lines.join("\n"));
    const seconds = ticks.length / VIDEO_FPS;
    const fade = Math.max(0, seconds - 0.4);
    // The master: lossless enough to scale from, the loop seam already in it.
    const master = join(dir, "master.mkv");
    ffmpeg(["-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-loop", "1", "-t", "1", "-i", join(dir, files.get(ticks[0])),
      "-filter_complex", `[0:v]fps=${VIDEO_FPS},format=yuv444p,settb=AVTB[a];[1:v]fps=${VIDEO_FPS},format=yuv444p,settb=AVTB[b];[a][b]xfade=transition=fade:duration=0.4:offset=${fade.toFixed(3)},trim=duration=${seconds.toFixed(3)}`,
      "-c:v", "libx264rgb", "-qp", "0", "-preset", "ultrafast", master]);
    if (KEEP) copyFileSync(master, join(KEEP, `${clip.name}.mkv`));

    const results = [];
    const out = name => join(name.endsWith(".mp4") ? MASTERS : OUT, name);
    // Whole-stage motion costs a full frame each tick: the animated images keep one tick in three there.
    const windows = [...rec.motion, [fade, seconds + 1]].map(([a, b]) => `between(t,${a.toFixed(2)},${b.toFixed(2)})`).join("+");
    const thin = fps => `fps=${fps},select='if(gt(${windows},0),not(mod(n,3)),1)',fps=${fps}`;
    const { webp, gif, mp4, poster } = clip.outputs;
    if (webp) {
      const mask = join(dir, "mask.png");
      await cornerMask(browser, webp.width, webp.height, webp.radius, mask);
      // The text preset at the highest quality that fits the budget.
      for (const quality of [70, 60, 50, 40]) {
        ffmpeg(["-i", master, "-i", mask, "-filter_complex",
          `[0:v]${thin(webp.fps)},scale=${webp.width}:${webp.height}:flags=lanczos,format=rgba[v];[1:v]alphaextract[m];[v][m]alphamerge`,
          "-c:v", "libwebp_anim", "-preset", "text", "-quality", String(quality), "-compression_level", "6", "-loop", "0", out(webp.name)]);
        webp.quality = quality;
        if (statSync(out(webp.name)).size <= webp.budget) break;
      }
      results.push(webp);
    }
    if (gif) {
      // 20 fps, then 10 if over; a flat palette last, which drops the dither's grain.
      for (const [fps, dither] of [[20, "bayer:bayer_scale=5"], [10, "bayer:bayer_scale=5"], [10, "none"]]) {
        ffmpeg(["-i", master, "-vf",
          `${thin(fps)},scale=${gif.width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${gif.colors ?? 128}:stats_mode=diff[p];[b][p]paletteuse=dither=${dither}:diff_mode=rectangle`,
          "-loop", "0", out(gif.name)]);
        gif.quality = `${fps} fps, ${dither.split(":")[0]}`;
        if (statSync(out(gif.name)).size <= gif.budget) break;
      }
      results.push(gif);
    }
    if (mp4) {
      mkdirSync(MASTERS, { recursive: true });
      ffmpeg(["-i", master, "-vf", `fps=${VIDEO_FPS},scale=${mp4.width}:${mp4.height}:flags=lanczos,format=yuv420p`,
        "-c:v", "libx264", "-preset", "slow", "-crf", String(mp4.crf ?? 22), "-profile:v", "high", "-movflags", "+faststart", "-an", out(mp4.name)]);
      results.push(mp4);
    }
    if (poster) {
      // Frame 0 is the thesis: the poster, from the lossless still taken before the clip moved.
      ffmpeg(["-i", rec.still, "-vf", `scale=${poster.width}:${poster.height}:flags=lanczos,split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=sierra2_4a`,
        "-compression_level", "9", out(poster.name)]);
      results.push(poster);
    }
    const rate = Math.round(rec.frames.length / ((rec.end - rec.begin) / 1000));
    const drift = seconds - clip.length;
    console.log(`${clip.name}: ${seconds.toFixed(1)} s (storyboard ${clip.length} s) with ${rate} painted frames/s`);
    if (Math.abs(drift) > 0.5) console.warn(`  length drifts ${drift.toFixed(1)} s from the storyboard`);
    if (rate < 24) console.warn(`  painted only ${rate} frames/s`);
    const over = [];
    for (const result of results) {
      const size = statSync(out(result.name)).size;
      console.log(`  ${result.name}: ${Math.round(size / 1024)} KB (budget ${Math.round(result.budget / 1024)} KB)${result.quality ? `, ${result.quality}` : ""}`);
      if (size > result.budget) over.push(result.name);
    }
    return over;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function newStage(browser, clip, prep = {}) {
  const format = FORMATS[clip.format];
  const context = await browser.newContext({
    viewport: format.size, deviceScaleFactor: clip.scale ?? format.scale, isMobile: true, hasTouch: true,
    colorScheme: "dark", locale: "en-US", timezoneId: "UTC", reducedMotion: "no-preference", serviceWorkers: "block",
    ...(prep.userAgent && { userAgent: prep.userAgent }),
  });
  if (clip.clockAt) await context.clock.install({ time: clip.clockAt });
  if (prep.permissions) await context.grantPermissions(prep.permissions, { origin: BASE });
  await serveStage(context, { handle: prep.handle });
  const page = await context.newPage();
  page.on("pageerror", error => console.warn(`${clip.name}: page error: ${error.message}`));
  page.on("console", message => message.type() === "error" && console.warn(`${clip.name}: ${message.text()}`));
  return { context, page, format };
}

/** Records one clip from its beats (record/clips.mjs) and writes its outputs. */
async function record(browser, clip, prep) {
  const { context, page, format } = await newStage(browser, clip, prep);
  await page.goto(`${BASE}/__stage/`);
  const scale = format.scale;
  const size = { width: format.size.width * scale, height: format.size.height * scale };
  const rec = new Recorder(await context.newCDPSession(page), size);
  const finger = new Finger(await context.newCDPSession(page), page);
  const stage = (fn, ...rest) => page.evaluate(fn, ...rest);
  const caption = key => {
    const [text, sub, clock] = CAPTIONS[clip.captions ?? clip.name][key] ?? [];
    if (text === undefined && key !== "none") throw new Error(`No caption ${key} for ${clip.name}`);
    return stage(([t, s, c]) => window.stage.caption(t, s, c), [text ?? "", sub, clock]);
  };
  const appFrame = () => page.frames().find(f => f !== page.mainFrame());
  const ctx = {
    page, context, finger, rec, stage, caption, base: BASE, format, browser, captions: CAPTIONS, prep,
    app: appFrame,
    /** Waits for `selector` in the phone app. */
    waitApp: (selector, options = {}) => appFrame().locator(selector).first().waitFor({ timeout: 20_000, ...options }),
    at: seconds => rec.at(seconds),
    /** Dims the device that is not acting, over 250 ms. */
    focus: mode => (rec.moves(300), stage(m => window.stage.focus(m), mode)),
    /** The camera, over 600 ms. */
    zoom: (...z) => (rec.moves(650), stage(v => window.stage.zoom(...v), z)),
    /** The end card over both devices. */
    endCard: () => (rec.moves(450), stage(() => {
      window.stage.focus("end");
      window.stage.end(true);
      window.stage.caption("");
    })),
    cue: name => stage(n => window.stage.cue(n), name),
    /** Sets the story's time on the phone: its status bar and the app's own clock. */
    clock: async (hhmm, epoch) => {
      if (epoch) await context.clock.setSystemTime(epoch);
      await stage(t => window.stage.clock(t), hhmm);
    },
    /** Types into the focused field of the phone app at 14 characters a second. */
    typeApp: async text => {
      for (const ch of text) {
        await page.keyboard.type(ch);
        await wait(1000 / 14);
      }
    },
    /** Types at the computer's prompt at 14 characters a second. */
    typeTerm: async (id, cls, prefix, text) => {
      for (let n = 1; n <= text.length; n++) {
        await stage(([i, c, p, t]) => window.stage.term.typed(i, c, p, t, false), [id, cls, prefix, text.slice(0, n)]);
        await wait(1000 / 14);
      }
      await stage(([i, c, p, t]) => window.stage.term.typed(i, c, p, t, true), [id, cls, prefix, text]);
    },
    /** A lossless PNG of the stage now, for posters and social images. */
    still: async file => {
      await page.screenshot({ path: file, type: "png" });
      return file;
    },
  };
  await clip.setup(ctx);
  await page.evaluate(() => document.fonts.ready);
  await wait(600);
  const stillDir = mkdtempSync(join(tmpdir(), `afar-still-`));
  rec.still = await ctx.still(join(stillDir, "frame0.png"));
  await rec.start();
  try {
    await clip.run(ctx);
  } catch (error) {
    // What the stage showed when a beat failed, to see why.
    const shot = join(tmpdir(), `afar-${clip.name}-failed.png`);
    await page.screenshot({ path: shot }).catch(() => {});
    console.error(`${clip.name} failed at ${rec.elapsed().toFixed(1)} s; the stage then: ${shot}`);
    throw error;
  }
  await rec.at(clip.length);
  await rec.stop();
  await context.close();
  const over = await render(browser, clip, rec);
  rmSync(stillDir, { recursive: true, force: true });
  return over;
}

const names = args.length ? args : Object.keys(CLIPS).filter(n => !CLIPS[n].isOptional);
const unknown = names.filter(n => !CLIPS[n]);
if (unknown.length) throw new Error(`Unknown clip: ${unknown.join(", ")}. Clips: ${Object.keys(CLIPS).join(", ")}`);
mkdirSync(OUT, { recursive: true });
const over = [];
for (const name of names) {
  const clip = { name, ...CLIPS[name] };
  const dir = mkdtempSync(join(tmpdir(), `afar-prep-${name}-`));
  // What a clip needs before its browser starts: clip F's pairing ticket and the camera video of its QR.
  const prep = clip.prepare ? await clip.prepare({ root: ROOT, base: BASE, chromium, dir }) : {};
  const browser = await chromium.launch({ headless: true, args: [`--force-device-scale-factor=${clip.scale ?? FORMATS[clip.format].scale}`, ...(prep.launchArgs ?? [])] });
  try {
    if (clip.stills) await clip.stills({ newStage: () => newStage(browser, clip), base: BASE, out: OUT, captions: CAPTIONS, tmp: dir });
    else over.push(...await record(browser, clip, prep));
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
if (!COMMIT_MP4 && existsSync(MASTERS)) console.log(`MP4 masters (upload as attachments, not committed): ${MASTERS}`);
if (over.length) {
  console.error(`Over budget: ${over.join(", ")}`);
  process.exitCode = 1;
}
