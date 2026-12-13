// The stage's runtime (see stage.html). record-demo.mjs drives it with `window.stage`;
// the phone app in the iframe posts `afar-demo` messages (web/src/remote/demo.ts) and
// the drawn computer mirrors them on the same frame. Every word the computer shows is
// either the scene's own row text or copied from the source that prints it.

const $ = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};
const esc = text => text.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
/** Claude's markdown as a terminal shows it: bold dropped, code tinted. */
const prose = md => esc(md).replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "<code>$1</code>");

/** Where each part sits, in CSS pixels of the stage. */
const LAYOUTS = {
  wide: {
    size: [1200, 800],
    phone: { x: 748, y: 16, bezel: 12, status: 24, app: [390, 720] },
    computer: { x: 48, y: 168, w: 664, h: 600 },
    glow: [955, 400],
  },
  tall: {
    size: [430, 930],
    phone: { x: 12, y: 152, bezel: 8, status: 20, app: [390, 740] },
    strip: { x: 12, y: 74, w: 406, h: 70 },
    glow: [215, 560],
  },
  "tall-phone": {
    size: [430, 930],
    phone: { x: 12, y: 112, bezel: 8, status: 20, app: [390, 740] },
    glow: [215, 520],
  },
};

const MARK = `<svg class="mark" viewBox="0 0 100 100"><circle cx="43.7" cy="50" r="23" fill="none" stroke="#eceae5" stroke-width="11"/><rect x="73.8" y="21.5" width="11" height="57" rx="5.5" fill="#43c6b1"/></svg>`;

const world = document.getElementById("world");
let layout;
let phone, iframe, computer, strip, termLines, statusLine, browserParts;
const app = () => iframe.contentWindow;

function place(el, x, y, w, h) {
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
}

function buildPhone(spec, src) {
  const w = spec.app[0] + spec.bezel * 2;
  const h = spec.app[1] + spec.status + spec.bezel * 2;
  phone = $("div", "device phone");
  place(phone, spec.x, spec.y, w, h);
  const screen = $("div", "screen");
  place(screen, spec.bezel, spec.bezel, spec.app[0], spec.app[1] + spec.status);
  screen.style.borderRadius = `${52 - spec.bezel}px`;
  const status = $("div", "status");
  status.style.height = `${spec.status}px`;
  status.innerHTML = `<span class="clock"></span><span class="camera"></span><span class="bars"><span class="signal"><i style="height:4px"></i><i style="height:6px"></i><i style="height:8px"></i><i style="height:11px"></i></span><span class="battery"><i></i></span></span>`;
  const camera = status.querySelector(".camera");
  camera.style.top = `${(spec.status - 11) / 2}px`;
  iframe = $("iframe");
  iframe.allow = "camera";
  place(iframe, 0, spec.status, spec.app[0], spec.app[1]);
  iframe.src = src;
  screen.append(status, iframe);
  phone.append(screen);
  world.append(phone);
  return new Promise(done => iframe.addEventListener("load", done, { once: true }));
}

function buildTerminal(spec, title) {
  computer = $("div", "device window");
  place(computer, spec.x, spec.y, spec.w, spec.h);
  const bar = $("div", "titlebar");
  bar.append($("span", "dot"), $("span", "dot"), $("span", "dot"), $("span", "title", title));
  const term = $("div", "term");
  termLines = $("div", "term-lines");
  term.append(termLines);
  statusLine = $("div", "statusline");
  computer.append(bar, term, statusLine);
  world.append(computer);
}

function buildBrowser(spec, opts) {
  computer = $("div", "device window browser");
  place(computer, spec.x, spec.y, spec.w, spec.h);
  const tabs = $("div", "tabs");
  for (const [i, name] of opts.tabs.entries()) {
    const tab = $("div", `tab${i === opts.tabs.length - 1 ? " on" : ""}`);
    tab.append($("i"), $("span", "", name));
    tabs.append(tab);
  }
  const address = $("div", "address");
  const url = $("div", "url");
  url.innerHTML = esc(opts.url);
  const profile = $("div", "profile");
  profile.innerHTML = `<i>${esc(opts.profile.slice(0, 1))}</i>${esc(opts.profile)}`;
  address.append(url, profile);
  const page = $("div", "page");
  const blank = $("div", "blank", opts.blank ?? "");
  const outline = $("div", "outline");
  const consoleStrip = $("div", "console");
  consoleStrip.innerHTML = `<div class="ch"><b>Console</b><span>Network</span></div>`;
  page.append(blank, outline, consoleStrip);
  computer.append(tabs, address, page);
  world.append(computer);
  browserParts = { tabs, url, page, outline, consoleStrip };
}

function buildStrip(spec, title) {
  strip = $("div", "device strip");
  place(strip, spec.x, spec.y, spec.w, spec.h);
  strip.innerHTML = `<div class="sh"><span>${esc(title)}</span><span class="ss"></span></div><div class="sl"></div><div class="sl"></div>`;
  world.append(strip);
  // The strip is a window onto the terminal kept off screen: its last two lines and its status line.
  computer = $("div", "window");
  computer.style.display = "none";
  termLines = $("div", "term-lines");
  statusLine = $("div", "statusline");
  computer.append(termLines, statusLine);
  document.body.append(computer);
}

/** The tall format's strip shows the terminal's last two lines, or the question it asks. */
function syncStrip() {
  if (!strip) return;
  const [a, b] = strip.querySelectorAll(".sl");
  const question = termLines.querySelector(".qbox");
  strip.classList.toggle("asking", Boolean(question));
  if (question) {
    a.className = "sl q";
    a.textContent = question.dataset.strip;
    b.className = "sl dim";
    b.textContent = question.dataset.stripSub ?? "";
  } else {
    const lines = [...termLines.querySelectorAll(".tl")].filter(l => !l.classList.contains("work")).slice(-2);
    while (lines.length < 2) lines.unshift(null);
    for (const [i, el] of [a, b].entries()) {
      const line = lines[i];
      el.className = `sl ${line ? [...line.classList].filter(c => c !== "tl" && c !== "typing").join(" ") : ""}`;
      el.textContent = line ? line.textContent : "";
    }
  }
  strip.querySelector(".ss").textContent = statusLine.textContent;
}

/** The terminal: lines that scroll up from the bottom, a working line kept last, the status line under it. */
const term = {
  line(cls, html, id) {
    let el = id ? termLines.querySelector(`[data-id="${id}"]`) : null;
    if (!el) {
      el = $("div");
      if (id) el.dataset.id = id;
      const work = termLines.querySelector(".tl.work");
      termLines.insertBefore(el, work);
    }
    el.className = `tl ${cls}`;
    el.innerHTML = html;
    syncStrip();
    return el;
  },
  remove(id) {
    termLines.querySelector(`[data-id="${id}"]`)?.remove();
    syncStrip();
  },
  work(isOn, text = "Working…") {
    const held = termLines.querySelector(".tl.work");
    if (!isOn) held?.remove();
    else if (held) held.textContent = text;
    else termLines.append(Object.assign($("div", "tl work"), { textContent: text }));
    syncStrip();
  },
  status(text) {
    statusLine.textContent = text;
    syncStrip();
  },
  clear() {
    termLines.textContent = "";
    syncStrip();
  },
  /** One more character of what the person types at the prompt (`cls` "prompt" or "shell"). */
  typed(id, cls, prefix, text, isDone) {
    const el = term.line(`${cls}${isDone ? "" : " typing"}`, `${prefix}${esc(text)}`, id);
    return el;
  },
  /** Claude Code's own question, with its own choices (the computer keeps the ones that widen permissions). */
  question(spec) {
    termLines.querySelector(".qbox")?.remove();
    const box = $("div", "qbox");
    box.dataset.strip = spec.strip;
    if (spec.stripSub) box.dataset.stripSub = spec.stripSub;
    box.innerHTML = `<div class="qh">${esc(spec.head)}</div>` +
      (spec.command ? `<div class="qcmd">${esc(spec.command)}</div>` : "") +
      (spec.diff ? `<div class="qdiff">${spec.diff.map(l => esc(`+ ${l}`)).join("\n")}</div>` : "") +
      (spec.ask ? `<div class="qask">${esc(spec.ask)}</div>` : "") +
      spec.choices.map((c, i) => `<div class="qc${i === 0 ? " sel" : ""}">${i === 0 ? "› " : "  "}${i + 1}. ${esc(c)}</div>`).join("");
    termLines.insertBefore(box, termLines.querySelector(".tl.work"));
    syncStrip();
  },
  clearQuestion() {
    termLines.querySelector(".qbox")?.remove();
    syncStrip();
  },
  /** Afar's pairing pane (plugin/src/ui/pair-pane.tsx), one step at a time. */
  pane(html, isSmall = false) {
    let el = termLines.querySelector(".pane");
    if (!el) {
      el = $("div", "pane");
      termLines.insertBefore(el, termLines.querySelector(".tl.work"));
    }
    el.classList.toggle("small", isSmall);
    el.innerHTML = html;
    syncStrip();
  },
};

/** Claude Code's own choices for each scripted decision, as the terminal offers them. */
const TERMINAL_QUESTIONS = {
  command: d => ({
    head: d.tool, command: d.command, ask: "Do you want to proceed?",
    choices: ["Yes", "Yes, and don't ask again for npm run migrate:* in this project", "No, and tell Claude what to do differently"],
    strip: `Run ${d.command}?`, stripSub: "1 Yes · 2 Don't ask again · 3 No",
  }),
  edit: d => ({
    head: `${d.tool} ${d.file.replace(/^.*\/code\/[^/]+\//, "")}`, diff: d.diff.lines.map(l => l.text),
    choices: ["Yes", "Yes, allow all edits during this session", "No, and tell Claude what to do differently"],
    strip: `Write ${d.file.replace(/^.*\/code\/[^/]+\//, "")}?`,
  }),
  question: d => ({
    head: d.questions[0].header, ask: d.questions[0].text, choices: d.questions[0].options.map(o => o.label),
    strip: d.questions[0].text,
  }),
};

/** What the drawn computer does when the phone's demo says something appeared. */
const terminalMirror = {
  row({ item, terminal }) {
    if (!item) return;
    if (item.kind === "step") {
      const count = item.detail ? ` <span class="count">${esc(item.detail)}</span>` : "";
      term.line(`step ${item.status === "running" ? "running" : ""}`, esc(item.title) + count, item.id);
      if (terminal) term.line("out", esc(terminal), `${item.id}:out`);
    } else if (item.kind === "claude" && item.markdown) term.line("said", prose(item.markdown), item.id);
    else if (item.kind === "user") term.line("prompt", esc(item.text), item.id);
  },
  reply({ itemId, text }) {
    term.line("said", prose(text), itemId);
  },
  decision(d) {
    const question = TERMINAL_QUESTIONS[d.kind];
    if (question) term.question(question(d));
  },
  cleared() {
    term.clearQuestion();
  },
  prompt({ text }) {
    term.line("prompt", esc(text));
  },
};

/** The browser window follows Claude's browser steps: its own tab in its group, the page, the click, DevTools. */
const browserMirror = {
  row({ item, terminal }) {
    if (!item || item.kind !== "step") return;
    const { tabs, url, page, outline, consoleStrip } = browserParts;
    if (item.tool.endsWith("browser_open")) {
      let tab = tabs.querySelector(".tab.grouped");
      if (!tab) {
        tabs.querySelectorAll(".tab").forEach(t => t.classList.remove("on"));
        const group = $("span", "group", stage.groupTitle);
        tab = $("div", "tab on grouped enter");
        tab.append($("i"), $("span", "", "example.com/pricing"));
        tabs.append(group, tab);
        url.innerHTML = "<b>example.com</b>/pricing";
      }
      if (item.status === "done") showPage("demo-monthly");
    } else if (item.tool.endsWith("browser_act")) {
      Object.assign(outline.style, stage.toggleRect);
      outline.classList.add("on");
      setTimeout(() => showPage("demo-yearly"), 180);
      setTimeout(() => outline.classList.remove("on"), 1000);
    } else if (item.tool.endsWith("browser_console") || item.tool.endsWith("browser_network")) {
      consoleStrip.classList.add("on");
      const isNet = item.tool.endsWith("browser_network");
      consoleStrip.append($("div", isNet ? "net" : "err", terminal ?? ""));
      const [cons, net] = consoleStrip.querySelectorAll(".ch > *");
      cons.outerHTML = isNet ? "<span>Console</span>" : "<b>Console</b>";
      net.outerHTML = isNet ? "<b>Network</b>" : "<span>Network</span>";
    }
    function showPage(id) {
      const img = $("img");
      img.src = app().__afarDemo.picture(id);
      page.insertBefore(img, outline);
      [...page.querySelectorAll("img")].slice(0, -1).forEach(old => old.remove());
    }
  },
};

let mirror = terminalMirror;
addEventListener("message", e => {
  if (e.origin !== location.origin || e.data?.source !== "afar-demo") return;
  mirror[e.data.type]?.(e.data.payload);
  stage.events.push(e.data.type);
});

function setCaption(text, sub, clock) {
  const box = document.getElementById("caption");
  for (const old of box.querySelectorAll(".cap:not(.out)")) {
    old.classList.add("out");
    setTimeout(() => old.remove(), 300);
  }
  if (!text) return;
  const cap = $("div", "cap in");
  const line = $("div", "line");
  if (clock) line.append($("span", "chip", clock));
  line.append($("span", "", text));
  cap.append(line);
  if (sub) cap.append($("div", "sub", sub));
  box.append(cap);
  requestAnimationFrame(() => requestAnimationFrame(() => cap.classList.remove("in")));
}

const stage = {
  events: [],
  groupTitle: "",
  toggleRect: {},
  layout: () => layout,

  /** Builds the stage for one clip and waits for the phone app's first paint. */
  async init(opts) {
    layout = LAYOUTS[opts.layout];
    document.body.className = opts.layout.startsWith("tall") ? "tall" : "wide";
    const [gx, gy] = layout.glow;
    document.getElementById("glow").style.background =
      `radial-gradient(520px 520px at ${gx}px ${gy}px, rgb(67 198 177 / 0.07), transparent 70%)`;
    if (opts.computer === "terminal" && layout.computer) buildTerminal(layout.computer, opts.title);
    if (opts.computer === "terminal" && layout.strip) buildStrip(layout.strip, opts.title);
    if (opts.computer === "browser") {
      // The page area keeps the drawn pricing page's 16:10, so the page shows whole.
      buildBrowser({ x: 40, y: 200, w: 680, h: 40 + 42 + 425 }, opts.browser);
      mirror = browserMirror;
      stage.groupTitle = opts.browser.group;
      stage.toggleRect = opts.browser.toggle;
    }
    if (opts.computer === "none") mirror = {};
    if (opts.status && statusLine) term.status(opts.status);
    document.getElementById("end").innerHTML = MARK + opts.end;
    stage.clock(opts.clock ?? "9:41");
    await buildPhone(layout.phone, opts.src);
  },

  caption: setCaption,
  clock(text) {
    phone ? (phone.querySelector(".clock").textContent = text) : queueMicrotask(() => stage.clock(text));
  },
  /** Dims the device that is not acting; "end" fades both under the end card. */
  focus(mode) {
    const set = (el, cls) => {
      if (!el) return;
      el.classList.toggle("dim", cls === "dim");
      el.classList.toggle("faint", cls === "faint");
    };
    const away = mode === "end" ? "faint" : "dim";
    set(phone, mode === "computer" || mode === "end" ? away : "");
    set(computer?.style.display === "none" ? strip : computer, mode === "phone" || mode === "end" ? away : "");
    if (strip && computer?.style.display !== "none") set(strip, mode === "phone" || mode === "end" ? away : "");
  },
  /** The camera: `scale` around a point of the stage, re-rasterised, over 600 ms. */
  zoom(scale, x = 0, y = 0) {
    world.style.transformOrigin = `${x}px ${y}px`;
    world.style.transform = scale === 1 ? "" : `scale(${scale})`;
  },
  end(isOn) {
    document.getElementById("end").classList.toggle("on", isOn);
    document.getElementById("end-scrim").classList.toggle("on", isOn);
  },

  /** The point at fractions `fx`, `fy` of an element in the phone app, in stage pixels as drawn now. */
  point(selector, fx = 0.5, fy = 0.5, text) {
    const doc = iframe.contentDocument;
    const all = [...doc.querySelectorAll(selector)].filter(el => !text || el.textContent.includes(text));
    // The first one fully in view, else the first drawn at all.
    const inView = e => {
      const r = e.getBoundingClientRect();
      return r.height > 0 && r.top >= 0 && r.bottom <= iframe.contentWindow.innerHeight;
    };
    const el = all.find(inView) ?? all.find(e => e.getBoundingClientRect().height > 0);
    if (!el) return undefined;
    const r = el.getBoundingClientRect();
    const frame = iframe.getBoundingClientRect();
    const k = frame.width / iframe.offsetWidth;
    return { x: frame.left + (r.left + r.width * fx) * k, y: frame.top + (r.top + r.height * fy) * k };
  },
  /** A finger's ring at a point; a hold fills an arc over `holdMs`. */
  tap(x, y, holdMs = 0, fillMs = holdMs) {
    const ring = $("div", "ring");
    Object.assign(ring.style, { left: `${x}px`, top: `${y}px` });
    if (fillMs > 0) {
      ring.innerHTML = `<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="25" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>`;
      ring.querySelector("circle").animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: fillMs, fill: "forwards", easing: "linear" });
    }
    document.getElementById("taps").append(ring);
    ring.animate([{ transform: "scale(.5)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 110, easing: "ease-out" });
    setTimeout(() => {
      ring.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.35)", opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" })
        .finished.then(() => ring.remove());
    }, Math.max(110, holdMs));
  },
  /** A finger's ring that travels with a swipe. */
  swipe(from, to, ms) {
    const ring = $("div", "ring");
    Object.assign(ring.style, { left: `${from.x}px`, top: `${from.y}px` });
    document.getElementById("taps").append(ring);
    const dx = to.x - from.x, dy = to.y - from.y;
    ring.animate([{ transform: "translate(0, 0)", opacity: 1 }, { transform: `translate(${dx}px, ${dy}px)`, opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(1.3)`, opacity: 0 }],
      { duration: ms + 260, easing: "ease-in-out", fill: "forwards" }).finished.then(() => ring.remove());
  },
  /** Keys typed at the computer, as a small chip by the terminal for 0.8 s. */
  keys(text, x, y) {
    const chip = $("div", "keys", text);
    Object.assign(chip.style, { left: `${x}px`, top: `${y}px` });
    document.body.append(chip);
    requestAnimationFrame(() => requestAnimationFrame(() => chip.classList.add("on")));
    setTimeout(() => chip.classList.remove("on"), 800);
    setTimeout(() => chip.remove(), 1100);
  },
  /** Runs the scene's next step in the phone app's demo. */
  cue(name) {
    app().__afarDemo.step(name);
  },
  elsewhere(decisionId) {
    app().__afarDemo.resolveElsewhere(decisionId);
  },
  appReady: () => Boolean(iframe?.contentDocument?.querySelector(".screen")),
  term,
};
window.stage = stage;
