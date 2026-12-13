// Development stand-in for the computer: pairs like the mod, then plays
// scripted sessions (fake-sessions.ts) so the phone's Pair screen and live
// thread can be checked against a real local relay. Run with
// `pnpm --filter @afar/web fake-computer` while `pnpm dev:relay` and
// `pnpm dev:web` are up.
//
//   AFAR_APP_ORIGIN  where the phone app runs (default http://127.0.0.1:5174)
//   AFAR_RELAY_URL   relay as the phone sees it (default: the app origin, which
//                    the Vite dev server proxies to the relay on port 8787)
//   AUTO_APPROVE=1   approve without asking for the code on stdin, after
//                    AUTO_APPROVE_DELAY_MS (default 0) so the code screen shows
//   FAKE_PACE_MS     delay between streamed text pieces (default 120)
import { createInterface } from "node:readline/promises";

import {
  b64urlDecode,
  b64urlEncode,
  createTicket,
  derivePairing,
  exportPublicKey,
  generateKeyPair,
  openWithTicket,
  sealWelcome,
  ticketToUrl,
} from "@afar/protocol";

import { playSessions } from "./fake-sessions";

const appOrigin = process.env.AFAR_APP_ORIGIN ?? "http://127.0.0.1:5174";
const relay = process.env.AFAR_RELAY_URL ?? appOrigin;
const computer = "DEV-LAPTOP";

const random = (n: number) => b64urlEncode(crypto.getRandomValues(new Uint8Array(n)));
const hash = async (token: string) =>
  b64urlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", b64urlDecode(token))));

async function call(path: string, init: RequestInit & { auth?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.auth) Object.assign(headers, { authorization: `Bearer ${init.auth}`, "x-afar-id": "computer" });
  const response = await fetch(`${relay}${path}`, { ...init, headers });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`);
  return response.json() as Promise<Record<string, unknown>>;
}

const token = random(32);
const { room } = (await call("/v1/rooms", {
  method: "POST",
  body: JSON.stringify({ computerTokenHash: await hash(token) }),
})) as { room: string };

const keys = await generateKeyPair({ extractable: true });
const machinePublicKey = await exportPublicKey(keys.publicKey);
const ticket = await createTicket({ relay, room, machinePublicKey });
await call(`/v1/rooms/${room}/tickets`, {
  method: "POST",
  auth: token,
  body: JSON.stringify({ ticketId: ticket.ticketId, expiresAt: ticket.expiresAt }),
});

const url = `${ticketToUrl(appOrigin, ticket)}&mk=${machinePublicKey}&cn=${computer}`;
console.log(`\nOpen on the phone:\n${url}\n`);

let after = 0;
let sealedHello: string | undefined;
while (!sealedHello && Date.now() < ticket.expiresAt) {
  const page = (await call(`/v1/rooms/${room}/poll?after=${after}&wait=25`, { auth: token })) as {
    messages: { rseq: number; t?: string; ticketId?: string; sealed?: string }[];
  };
  for (const m of page.messages) {
    after = Math.max(after, m.rseq);
    if (m.t === "hello" && m.ticketId === ticket.ticketId) sealedHello = m.sealed;
  }
}
if (!sealedHello) throw new Error("ticket expired before the phone said hello");

const hello = (await openWithTicket(ticket, sealedHello)) as { devicePublicKey: string; label: string };
const { key: pairKey, confirmCode } = await derivePairing({
  ownPrivateKey: keys.privateKey,
  ownPublicKey: machinePublicKey,
  peerPublicKey: hello.devicePublicKey,
  role: "computer",
  ticketId: ticket.ticketId,
  ticketSecret: ticket.secret,
});
console.log(`${hello.label} wants to pair. Expected code: ${confirmCode}`);

if (process.env.AUTO_APPROVE === "1") {
  await new Promise(resolve => setTimeout(resolve, Number(process.env.AUTO_APPROVE_DELAY_MS ?? 0)));
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question("Type the code shown on the phone: ")).replace(/\s/g, "");
  rl.close();
  if (typed !== confirmCode) throw new Error("code does not match; nothing was paired");
}

const deviceId = random(16);
const deviceToken = random(32);
await call(`/v1/rooms/${room}/devices`, {
  method: "POST",
  auth: token,
  body: JSON.stringify({ deviceId, deviceTokenHash: await hash(deviceToken) }),
});
await call(`/v1/tickets/${ticket.ticketId}/reply`, {
  method: "POST",
  auth: token,
  body: JSON.stringify({
    sealed: await sealWelcome(pairKey, ticket.ticketId, { v: 1, kind: "welcome", deviceId, deviceToken, computer }),
  }),
});
console.log(`Paired ${hello.label} as ${deviceId}. Playing sessions; Ctrl+C to stop.`);
await playSessions({ relay, room, token, deviceId, pairKey });
