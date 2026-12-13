// Clip F's pairing, for real: the phone app (unpaired, not in demo mode) scans a pairing QR from
// a fake camera and runs Afar's own pairing code against a stand-in relay answered here, while
// this script plays the computer's half with the same protocol package the mod uses. The QR the
// drawn terminal shows encodes the public demo address instead (clip F).
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** A made-up relay on a reserved domain: every request to it is answered in the recorder, never sent. */
const RELAY = "https://relay.example.com";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

/**
 * Makes a pairing ticket for `computer`, the camera video of its QR, and the relay's answers.
 * `confirm()` is the computer accepting the six digits typed into it.
 */
export async function stagePairing({ root, appOrigin, computer, chromium, dir }) {
  const protocol = await import(pathToFileURL(join(root, "packages/protocol/dist/index.js")).href);
  const { renderSVG } = await import(pathToFileURL(join(root, "plugin/src/vendor/deps.js")).href);
  const machine = await protocol.generateKeyPair();
  const machinePublicKey = await protocol.exportPublicKey(machine.publicKey);
  const ticket = await protocol.createTicket({ relay: RELAY, room: "demo-room", machinePublicKey, ttlMs: 180_000 });
  // As the mod builds the link (plugin/src/pairing/controller.ts): the ticket, the machine's key and its name.
  const link = `${protocol.ticketToUrl(appOrigin, ticket)}&${new URLSearchParams({ mk: machinePublicKey, cn: computer })}`;

  // The camera's view of the QR, drawn by the mod's own QR code (plugin/src/ui/qr.ts settings).
  const svg = renderSVG(link, { ecc: "L", border: 2, pixelSize: 6 });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 420, height: 420 } });
  await page.setContent(`<body style="margin:0;background:#fff">${svg.replace("<svg", '<svg width="420" height="420"')}</body>`);
  const png = join(dir, "qr.png");
  await page.screenshot({ path: png });
  await browser.close();
  const camera = join(dir, "camera.y4m");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-i", png, "-t", "8", "-r", "30",
    "-vf", "scale=300:300,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0x34332f,format=yuv420p", camera]);

  let paired;
  let welcome;
  let label = "";
  const state = { isPaired: false };

  /** The stand-in relay: hello in, then the computer's welcome once the digits are typed. */
  async function handle(route, url) {
    if (url.origin !== RELAY) return false;
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS }), true;
    if (url.pathname.endsWith("/hello")) {
      const hello = protocol.parseHello(await protocol.openWithTicket(ticket, JSON.parse(request.postData()).sealed));
      label = hello.label;
      paired = await protocol.derivePairing({
        ownPrivateKey: machine.privateKey, ownPublicKey: machinePublicKey, peerPublicKey: hello.devicePublicKey,
        role: "computer", ticketId: ticket.ticketId, ticketSecret: ticket.secret,
      });
      await route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: "{}" });
      return true;
    }
    if (url.pathname.endsWith("/reply")) {
      // A long poll, kept short: the phone asks again until the welcome is there.
      for (let i = 0; i < 10 && !welcome; i++) await new Promise(done => setTimeout(done, 100));
      await route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ sealed: welcome ?? null }) });
      return true;
    }
    await route.fulfill({ status: 404, headers: CORS });
    return true;
  }

  return {
    camera,
    handle,
    state,
    fingerprint: ticket.fp,
    expiresAt: ticket.expiresAt,
    /** The six digits both sides derived, once the phone said hello. */
    code: () => paired?.confirmCode,
    /** The phone's own name for itself, as it sent it ("iPhone · Safari"). */
    label: () => label,
    async confirm() {
      welcome = await protocol.sealWelcome(paired.key, ticket.ticketId, { v: 1, kind: "welcome", deviceId: "demo-phone", deviceToken: "demo-token", computer });
      state.isPaired = true;
    },
  };
}
