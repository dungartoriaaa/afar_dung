import { b64urlEncode, derivePairing, exportPublicKey, generateKeyPair, open as decrypt, seal } from "@afar/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { deviceStore, type PairedComputer } from "./device-store";
import { LinkState } from "./link-state";
import { createLiveClient } from "./live";
import { removalNotice, revokeSelf } from "./self-revoke";
import type { Snapshot } from "./live-state";
import { Outbox } from "./outbox";
import { SWITCH_AFTER_MS } from "./relay-paths";
import { FakeSocket, open, say } from "./test-socket";

const primary = { relay: "https://primary.example", deviceToken: "first-token" };
const standby = { relay: "https://standby.example", deviceToken: "second-token" };
const room = "a".repeat(32);
const page = new EventTarget();
type Client = ReturnType<typeof createLiveClient>;
let client: Client;
let paired: PairedComputer;

const ready = (ws: FakeSocket) => { open(ws); say(ws, { t: "ready" }); };
const frames = (ws: FakeSocket) => ws.sent.flatMap(raw => JSON.parse(raw));
const ok = (body: object) => Response.json(body);

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  vi.stubGlobal("fetch", async (url: string) => ok(url.endsWith("/v1/info") ? { afar: 1 } : { messages: [] }));
  vi.spyOn(db, "write").mockResolvedValue(undefined);
  vi.spyOn(deviceStore, "save").mockResolvedValue(undefined);
  const phone = await generateKeyPair();
  const machinePublicKey = await exportPublicKey((await generateKeyPair()).publicKey);
  const { key: pairKey } = await derivePairing({ ownPrivateKey: phone.privateKey, ownPublicKey: await exportPublicKey(phone.publicKey),
    peerPublicKey: machinePublicKey, role: "device", ticketId: b64urlEncode(new Uint8Array(16)), ticketSecret: b64urlEncode(new Uint8Array(32)) });
  paired = { ...primary, room, computer: "Laptop", deviceId: "phone", pairedAt: 0, privateKey: phone.privateKey, pairKey, machinePublicKey,
    paths: [primary, standby] };
  client = createLiveClient(paired, undefined);
  ready(FakeSocket.last!);
});

afterEach(() => {
  client?.close?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("unpairs through a confirmed direct link while the relay is unreachable", async () => {
  const posted = vi.fn().mockRejectedValue(new Error("relay offline"));
  vi.stubGlobal("fetch", posted);
  let message: unknown;
  await revokeSelf(paired, async envelope => {
    message = await decrypt({ key: paired.pairKey, envelope, expectedFrom: paired.deviceId, self: "computer" });
    return true;
  });
  expect(message).toEqual({ v: 1, type: "device.revoke", deviceId: paired.deviceId });
  expect(removalNotice()).toBeUndefined();
  expect(posted.mock.calls.filter(([url]) => String(url).endsWith("/send"))).toHaveLength(0);
});

async function deliver(ws: FakeSocket, rseq: number, seq: number, message: object) {
  const envelope = await seal({ key: paired.pairKey, from: "computer", to: paired.deviceId, room, seq, payload: { v: 1, ...message } });
  say(ws, { rseq, envelope });
}

describe("the phone switching relays", () => {
  it("drains a responsive standby again while one read of a different standby is still pending", async () => {
    client.close?.();
    const healthy = { relay: "https://third.example", deviceToken: "third-token" };
    const decision = await seal({ key: paired.pairKey, from: "computer", to: paired.deviceId, room, seq: 1,
      payload: { v: 1, type: "decision.request", sessionId: "s", decisionId: "d", kind: "command", text: "Continue?", choices: [] } });
    const polls: string[] = [];
    const acks: string[] = [];
    let stalled!: AbortSignal;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      const origin = new URL(url).origin;
      if (url.includes("/poll?")) {
        polls.push(origin);
        if (origin === standby.relay) {
          stalled = init.signal!;
          return new Promise<Response>((_, reject) => stalled.addEventListener("abort", () => reject(stalled.reason), { once: true }));
        }
        return Promise.resolve(ok({ messages: [{ rseq: 1, envelope: decision }] }));
      }
      if (url.endsWith("/send")) acks.push(origin);
      return Promise.resolve(ok({}));
    });
    client = createLiveClient({ ...paired, paths: [primary, standby, healthy] }, undefined);
    const ws = FakeSocket.last!;
    ready(ws);
    expect(polls).toEqual([standby.relay, healthy.relay]);
    await vi.waitFor(() => expect(client.waiting().map(d => d.id)).toEqual(["d"]));
    page.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(acks).toEqual([healthy.relay]));
    say(ws, { t: "ready" });
    expect(polls).toEqual([standby.relay, healthy.relay, healthy.relay]);
    client.close?.();
    expect(stalled.aborted).toBe(true);
  });

  it("cancels a superseded standby read and polls the same address with its replacement token", async () => {
    const token = b64urlEncode(new Uint8Array(32));
    const calls: { auth: string | null; signal: AbortSignal }[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      calls.push({ auth: new Headers(init.headers).get("authorization"), signal: init.signal! });
      return new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true }));
    });
    const ws = FakeSocket.last!;
    say(ws, { t: "ready" });
    await deliver(ws, 1, 1, { type: "relay.path", relay: standby.relay, deviceToken: token });
    await vi.waitFor(() => expect(calls[0]?.signal.aborted).toBe(true));
    say(ws, { t: "ready" });
    expect(calls.map(c => c.auth)).toEqual([`Bearer ${standby.deviceToken}`, `Bearer ${token}`]);
    expect(calls[1]!.signal.aborted).toBe(false);
  });

  it("leaves a standby decision in its mailbox until a snapshot containing it commits", async () => {
    let finishOlder!: () => void;
    vi.mocked(db.write).mockImplementationOnce(() => new Promise(resolve => { finishOlder = resolve; }));
    page.dispatchEvent(new Event("pagehide"));
    const envelope = await seal({ key: paired.pairKey, from: "computer", to: paired.deviceId, room, seq: 5,
      payload: { v: 1, type: "decision.request", sessionId: "s", decisionId: "d", kind: "command", text: "Continue?", choices: [] } });
    const acks: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/send")) acks.push(JSON.parse(String(init?.body)));
      return ok({ messages: [{ rseq: 42, envelope }] });
    });
    const ws = FakeSocket.last!;
    say(ws, { t: "ready" });
    await vi.waitFor(() => expect(client.waiting().map(d => d.id)).toEqual(["d"]));
    finishOlder();
    await vi.advanceTimersByTimeAsync(0);
    expect(acks).toEqual([]);
    vi.mocked(db.write).mockRejectedValueOnce(new Error("write aborted"));
    page.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(acks).toEqual([]);
    let commit!: () => void;
    vi.mocked(db.write).mockImplementationOnce((_store, act) => new Promise(resolve => {
      act({ put(record: Snapshot) { expect(record.waiting.map(d => d.id)).toEqual(["d"]); } } as IDBObjectStore);
      commit = resolve;
    }));
    page.dispatchEvent(new Event("pagehide"));
    expect(acks).toEqual([]);
    commit();
    await vi.waitFor(() => expect(acks).toEqual([{ t: "ack", rseq: 42 }]));
    expect(frames(ws).filter(f => f.t === "ack")).toEqual([]);
    expect(new LinkState(room, "phone", primary.relay).cursor).toBe(0);
  });

  it("restores the snapshot's replay guard if the page stopped before the standby ack", async () => {
    const messages = await Promise.all([
      { type: "session.update", session: { sessionId: "s", title: "Work", status: "working" } },
      { type: "turn.delta", sessionId: "s", rowId: "row", text: "Once" },
    ].map(async (message, n) => ({ rseq: n + 10, envelope: await seal({ key: paired.pairKey, from: "computer", to: paired.deviceId,
      room, seq: n + 1, payload: { v: 1, ...message } }) })));
    const acks: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/send")) acks.push(JSON.parse(String(init?.body)));
      return ok({ messages });
    });
    const first = client.open("s");
    say(FakeSocket.last!, { t: "ready" });
    await vi.waitFor(() => expect(first.items()).toContainEqual(expect.objectContaining({ markdown: "Once" })));
    let saved!: Snapshot;
    let rows: Snapshot["threads"]["s"] = [];
    vi.mocked(db.write).mockImplementationOnce(async (_store, act) => {
      act({ put(value: Snapshot | typeof rows, key: string) {
        if (key === room) saved = value as Snapshot;
        else rows = value as typeof rows;
      } } as IDBObjectStore);
    });
    // Closing commits its final snapshot without updating the old socket's link metadata.
    client.close?.();
    expect(saved).toBeDefined();
    acks.length = 0;
    client = createLiveClient(paired, { ...saved, kept: undefined, threads: { s: rows } });
    const reloaded = client.open("s");
    ready(FakeSocket.last!);
    await vi.waitFor(() => expect(acks).toEqual([{ t: "ack", rseq: 11 }]), { timeout: 4_000 });
    expect(reloaded.items().filter(row => row.kind === "claude").map(row => row.markdown)).toEqual(["Once"]);
  });

  it("retries an interrupted standby path update before advancing its replay guard", async () => {
    const extra = { relay: "https://extra.example", deviceToken: b64urlEncode(new Uint8Array(32)) };
    const envelope = await seal({ key: paired.pairKey, from: "computer", to: paired.deviceId, room, seq: 91,
      payload: { v: 1, type: "relay.path", ...extra } });
    const acks: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/send")) acks.push(JSON.parse(String(init?.body)));
      return ok({ messages: url.startsWith(standby.relay) ? [{ rseq: 2, envelope }] : [] });
    });
    let fail!: () => void;
    vi.mocked(deviceStore.save).mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = () => reject(new Error("aborted")); }));
    say(FakeSocket.last!, { t: "ready" });
    await vi.waitFor(() => expect(fail).toBeTypeOf("function"));
    page.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(new LinkState(room, paired.deviceId, primary.relay).guard.accept(91)).toBe(true);
    fail();
    await vi.advanceTimersByTimeAsync(0);
    expect(acks).toEqual([]);
    say(FakeSocket.last!, { t: "ready" });
    await vi.waitFor(() => expect(deviceStore.save).toHaveBeenCalledTimes(2));
    page.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(acks).toEqual([{ t: "ack", rseq: 2 }]));
    expect(new LinkState(room, paired.deviceId, primary.relay).guard.accept(91)).toBe(false);
  });

  it("keeps the decision, queued prompt and its ciphertext, and acknowledges only the new relay's own inbox", async () => {
    const first = FakeSocket.last!;
    await deliver(first, 39, 1, { type: "session.update", session: { sessionId: "s", title: "Work", status: "working" } });
    await deliver(first, 40, 2, { type: "decision.request", sessionId: "s", decisionId: "d", kind: "command", text: "Continue?", choices: [] });
    await vi.waitFor(() => expect(client.waiting().map(d => d.id)).toEqual(["d"]));
    const view = client.open("s");
    await client.sendPrompt("s", "When ready");
    expect(view.queue().map(p => p.text)).toEqual(["When ready"]);
    const [prompt] = new Outbox(room).load();
    expect(frames(first)).toContainEqual(prompt);
    say(first, { t: "stored", seq: prompt!.seq });
    expect(new Outbox(room).load()).toEqual([]);

    // The old snapshot has the decision, but IndexedDB has not committed it yet.
    let finishSave!: () => void;
    vi.mocked(db.write).mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; }));
    page.dispatchEvent(new Event("pagehide"));
    expect(finishSave).toBeTypeOf("function");
    first.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(SWITCH_AFTER_MS);
    const second = FakeSocket.last!;
    expect(second.url).toBe(`wss://standby.example/v1/rooms/${room}/ws`);
    ready(second);
    expect(frames(second)).toContainEqual({ t: "auth", id: "phone", token: standby.deviceToken, after: 0 });
    expect(frames(second)).toContainEqual(prompt);
    expect(view.queue().map(p => p.text)).toEqual(["When ready"]);
    expect(view.decision()?.id).toBe("d");

    finishSave();
    await vi.advanceTimersByTimeAsync(0);
    expect(frames(second).filter(f => f.t === "ack")).toEqual([]);
    expect(new LinkState(room, "phone", standby.relay).cursor).toBe(0);
    await deliver(second, 1, 3, { type: "decision.resolved", sessionId: "s", decisionId: "d", answeredBy: "computer" });
    await vi.waitFor(() => expect(view.decision()).toBeUndefined());
    page.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(frames(second).filter(f => f.t === "ack")).toEqual([{ t: "ack", rseq: 1 }]);
    expect(new LinkState(room, "phone", standby.relay).cursor).toBe(1);
  });

  it("stays on the primary when it reconnects while a standby check is in flight", async () => {
    let finishCheck!: (response: Response) => void;
    vi.stubGlobal("fetch", async (url: string) => url.endsWith("/v1/info")
      ? new Promise<Response>(resolve => { finishCheck = resolve; }) : ok({ messages: [] }));
    FakeSocket.last!.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(SWITCH_AFTER_MS);
    expect(finishCheck).toBeTypeOf("function");
    const reconnected = FakeSocket.last!;
    expect(reconnected.url).toBe(`wss://primary.example/v1/rooms/${room}/ws`);
    ready(reconnected);
    finishCheck(ok({ afar: 1 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(client.connection()).toBe("live");
    expect(FakeSocket.last).toBe(reconnected);
    expect(deviceStore.save).not.toHaveBeenCalled();
  });

  it("does not reopen the old computer after leaving it during a standby probe", async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", async (url: string) => url.endsWith("/v1/info")
      ? new Promise<Response>(resolve => { finish = resolve; }) : ok({ messages: [] }));
    FakeSocket.last!.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(SWITCH_AFTER_MS);
    const last = FakeSocket.last;
    client.close?.();
    finish(ok({ afar: 1 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(deviceStore.save).not.toHaveBeenCalled();
    expect(FakeSocket.last).toBe(last);
  });

  it("does not reopen a closed client when saving its next relay finishes", async () => {
    let finish!: () => void;
    vi.mocked(deviceStore.save).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    FakeSocket.last!.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(SWITCH_AFTER_MS);
    const last = FakeSocket.last;
    client.close?.();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeSocket.last).toBe(last);
  });
});

describe("answering a decision on the live connection", () => {
  it("queues one answer for simultaneous taps and ignores later taps for the resolved id", async () => {
    const ws = FakeSocket.last!;
    const request = { type: "decision.request", sessionId: "s", decisionId: "d", kind: "command", text: "Check the notes?",
      choices: [{ choiceId: "once", label: "Yes" }] };
    await deliver(ws, 1, 1, request);
    await vi.waitFor(() => expect(client.waiting().map(d => d.id)).toEqual(["d"]));
    const answer = { decisionId: "d", choiceIds: ["once"] };
    vi.spyOn(crypto.subtle, "encrypt").mockRejectedValueOnce(new Error("seal failed"));
    await expect(client.answer("s", answer)).rejects.toThrow("seal failed");
    expect(client.waiting().map(d => d.id)).toEqual(["d"]);
    await client.answer("another-session", answer);
    await Promise.all([client.answer("s", answer), client.answer("s", answer)]);
    await client.answer("s", answer);
    const sent = frames(ws).filter(frame => frame.k === "d");
    expect(sent).toHaveLength(1);
    expect(await decrypt({ key: paired.pairKey, envelope: sent[0], expectedFrom: paired.deviceId, self: "computer" }))
      .toMatchObject({ type: "decision.answer", sessionId: "s", ...answer });
  });
});

describe("starting a session on the live connection", () => {
  it.each([[{ permissionMode: "auto" }, "auto"], [{}, "default"]] as const)(
    "sends the selected Desktop row's mode, including its displayed default (%j)", async (settings, expected) => {
      const ws = FakeSocket.last!;
      const row = { key: "permissionMode", label: "Mode", kind: "choice", value: "default" };
      await deliver(ws, 1, 1, { type: "accounts.list", accounts: [], environments: [{ id: "desktop", canStart: true }] });
      await deliver(ws, 2, 2, { type: "projects.list", projects: [], settings: [
        { ...row, environment: "terminal", options: ["default"] },
        { ...row, environment: "desktop", options: ["default", "auto"] },
      ] });
      await vi.waitFor(() => expect(client.projects().settings).toHaveLength(2));
      void client.openSession("/projects/shop", undefined, undefined, "Review", undefined, settings, undefined, "desktop");
      await vi.waitFor(async () => {
        const outbound = frames(ws).filter(frame => frame.from === paired.deviceId);
        const asks = await Promise.all(outbound.map(envelope => decrypt({ key: paired.pairKey, envelope, expectedFrom: paired.deviceId, self: "computer" })));
        expect(asks).toContainEqual(expect.objectContaining({ type: "session.new", environment: "desktop", permissionMode: expected }));
      });
    });
});
