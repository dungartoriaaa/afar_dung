import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import { b64urlDecode, b64urlEncode } from "@afar/protocol";

import type { Decision, Session } from "../model/types";
import type { RemoteClient } from "../remote/client";
import type { PairedComputer } from "../remote/device-store";
import { createIdleClient } from "../remote/idle";

// Node gets Solid's server build, where effects never run; switching rests on
// them (a revoke, the push key), so this file uses the browser build.
vi.mock("solid-js", () => import("solid-js/dist/solid.js" as string));

// What lies under app/remote.ts, kept in memory: the stored pairings, the
// thread cache, forgetting a computer, and a client per started computer.
type FakeClient = RemoteClient & { room: string; closed: number; unpaired: number; pushes: (string | undefined)[]; revoke(): void;
  list(sessions: Session[], waiting: Decision[]): void };

const fake = vi.hoisted(() => ({
  stored: [] as { room: string; computer: string; pairedAt: number }[],
  started: [] as unknown[],
  forgotten: [] as string[],
  keys: {} as Record<string, string>,
}));

vi.mock("../remote/device-store", () => ({ deviceStore: { list: async () => [...fake.stored] } }));
vi.mock("../remote/cache", () => ({ threadCache: { load: async () => undefined } }));
vi.mock("../remote/forget", () => ({ forgetComputer: async (paired: PairedComputer) => void fake.forgotten.push(paired.room) }));
vi.mock("../remote/live", () => ({ createLiveClient: (paired: PairedComputer) => liveClient(paired) }));

function liveClient(paired: PairedComputer): FakeClient {
  const [revoked, setRevoked] = createSignal(false);
  const [sessions, setSessions] = createSignal<Session[]>([]);
  const [waiting, setWaiting] = createSignal<Decision[]>([]);
  const client: FakeClient = {
    ...createIdleClient(),
    room: paired.room,
    closed: 0,
    unpaired: 0,
    pushes: [],
    revoked,
    revoke: () => setRevoked(true),
    sessions,
    waiting,
    list(list, decisions) {
      setSessions(list);
      setWaiting(decisions);
    },
    computer: () => ({ name: paired.computer, fingerprint: "" }),
    pushKey: () => fake.keys[paired.room],
    async sendPush(target) {
      client.pushes.push(target?.endpoint);
    },
    async unpair() {
      client.unpaired += 1;
    },
    close() {
      client.closed += 1;
    },
  };
  fake.started.push(client);
  return client;
}

/** The clients started for a room, oldest first. */
const clientsOf = (room: string) => (fake.started as FakeClient[]).filter(c => c.room === room);

const laptop = { room: "laptop", computer: "Laptop", pairedAt: 1_000 };
const server = { room: "server", computer: "Server", pairedAt: 2_000 };

/** A fresh app launch: app/remote.ts loaded anew over what this phone keeps. */
async function launch(...computers: (typeof laptop)[]) {
  fake.stored.splice(0, Infinity, ...computers);
  vi.resetModules();
  const app = await import("./remote");
  await app.startRemote();
  return app;
}

const settle = () => vi.advanceTimersByTimeAsync(1);
/** Past the moment the computers not shown connect. */
const othersConnect = () => vi.advanceTimersByTimeAsync(2_000);

// Just enough of a page for app/remote.ts and the router it uses.
const history = { state: null, replaceState: vi.fn(), pushState: vi.fn() };
Object.assign(globalThis, { location: { search: "", pathname: "/s/a-session" }, history, addEventListener() {} });

beforeEach(() => {
  // The computers not shown connect a moment after launch: a launch of an earlier test must not connect in a later one.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  localStorage.clear();
  localStorage.setItem("afar.locale", "en");
  history.replaceState.mockClear();
  fake.started.length = 0;
  fake.forgotten.length = 0;
  fake.keys = {};
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("the computer the phone shows", () => {
  it("is the newest pairing at first, with the others ready to switch to", async () => {
    const app = await launch(server, laptop);
    expect(app.mode).toBe("live");
    expect(app.activeRoom()).toBe("server");
    expect(app.remote.computer()?.name).toBe("Server");
    expect(app.pairedComputers().map(c => c.room)).toEqual(["laptop", "server"]);
    expect(app.canSwitch()).toBe(true);
  });

  it("cannot be switched with one computer paired", async () => {
    const app = await launch(laptop);
    expect(app.canSwitch()).toBe(false);
  });

  it("switches to the picked computer, keeping the one before connected", async () => {
    const app = await launch(laptop, server);
    await app.switchComputer("laptop");
    expect(app.activeRoom()).toBe("laptop");
    expect(app.remote.computer()?.name).toBe("Laptop");
    expect(clientsOf("server")[0]!.closed).toBe(0);
    expect(clientsOf("laptop")).toHaveLength(1);
  });

  it.each(["list", "thread"])("leaves startup before showing another computer's %s", async destination => {
    const app = await launch(laptop, server);
    const { pickComputer, openOn } = await import("./computers");
    const { navigate, route } = await import("./router");
    navigate({ name: "new" });
    await pickComputer("server");
    expect(route()).toEqual({ name: "new" });
    const switching = destination === "list" ? pickComputer("laptop") : openOn("laptop", "its-session");
    // The next computer may still be reading its cache when the first one replies.
    expect(route()).toEqual({ name: "home" });
    expect(history.replaceState).toHaveBeenLastCalledWith(null, "", "/");
    await switching;
    expect(app.activeRoom()).toBe("laptop");
    expect(route()).toEqual(destination === "list" ? { name: "home" } : { name: "thread", sessionId: "its-session" });
  });

  it("connects every other computer in the background, once, a moment after the shown one", async () => {
    const app = await launch(laptop, server);
    expect(fake.started).toHaveLength(1);
    await othersConnect();
    expect(clientsOf("laptop")).toHaveLength(1);
    // Switching is a swap of clients, both ways: nothing starts again, nothing closes.
    await app.switchComputer("laptop");
    await app.switchComputer("server");
    expect(fake.started).toHaveLength(2);
    expect(app.clientOf("laptop")).toBe(clientsOf("laptop")[0]);
    expect((fake.started as FakeClient[]).map(c => c.closed)).toEqual([0, 0]);
  });

  it("stays on the picked computer at the next launch", async () => {
    const first = await launch(laptop, server);
    await first.switchComputer("laptop");
    const again = await launch(laptop, server);
    expect(again.activeRoom()).toBe("laptop");
  });

  it("does nothing for the computer already shown or an unknown one", async () => {
    const app = await launch(laptop, server);
    await app.switchComputer("server");
    await app.switchComputer("gone");
    expect(fake.started).toHaveLength(1);
    expect(clientsOf("server")[0]!.closed).toBe(0);
  });
});

describe("unpairing from Settings", () => {
  it("forgets the computer named, not the one shown", async () => {
    const app = await launch(laptop, server);
    expect(await app.unpairComputer("laptop")).toBe(true);
    expect(fake.forgotten).toEqual(["laptop"]);
    const shown = clientsOf("server")[0]!;
    expect(shown.unpaired).toBe(0);
    expect(shown.closed).toBe(0);
    expect(app.activeRoom()).toBe("server");
    expect(app.pairedComputers().map(c => c.room)).toEqual(["server"]);
    expect(app.canSwitch()).toBe(false);
  });

  it("switches to the computer left when the shown one is unpaired", async () => {
    const app = await launch(laptop, server);
    expect(await app.unpairComputer("server")).toBe(true);
    const unpaired = clientsOf("server")[0]!;
    expect(unpaired.unpaired).toBe(1);
    // Closing saves the cache, which unpairing has just removed.
    expect(unpaired.closed).toBe(0);
    expect(app.activeRoom()).toBe("laptop");
    expect(app.remote.computer()?.name).toBe("Laptop");
  });

  it("says so when no computer is left", async () => {
    const app = await launch(laptop);
    expect(await app.unpairComputer("laptop")).toBe(false);
    expect(app.pairedComputers()).toEqual([]);
  });
});

describe("a computer in the background", () => {
  it("is unpaired through its own client, which stops its link before what it kept goes", async () => {
    const app = await launch(laptop, server);
    await othersConnect();
    expect(await app.unpairComputer("laptop")).toBe(true);
    expect(clientsOf("laptop")[0]!.unpaired).toBe(1);
    expect(app.clientOf("laptop")).toBeUndefined();
    expect(app.activeRoom()).toBe("server");
  });

  it("that removed this phone leaves the list while the shown one stays", async () => {
    const app = await launch(laptop, server);
    await othersConnect();
    clientsOf("laptop")[0]!.revoke();
    await vi.waitFor(() => expect(app.pairedComputers().map(c => c.room)).toEqual(["server"]));
    expect(app.activeRoom()).toBe("server");
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it("says in the switcher whether it is connected, what runs there and what waits on the person", async () => {
    const app = await launch(laptop, server);
    const computers = await import("./computers");
    expect(computers.computerStatuses(0).find(s => s.room === "laptop")).toMatchObject({ reach: "unknown", running: 0, needs: 0 });
    await othersConnect();
    const session = (id: string, state: Session["state"]) =>
      ({ id, title: id, folder: "~/p", surface: "cli", accountId: "", state, activity: "", updatedAt: 1 }) as Session;
    clientsOf("laptop")[0]!.list([session("l1", "working"), session("l2", "idle")],
      [{ kind: "tool", id: "d1", sessionId: "l2", tool: "Bash", summary: "", choices: [] }]);
    expect(computers.computerStatuses(0).map(s => [s.room, s.isShown, s.running, s.needs])).toEqual([["laptop", false, 1, 1], ["server", true, 0, 0]]);
    expect(computers.needsElsewhere().map(t => [t.computer, t.session.id])).toEqual([["Laptop", "l2"]]);
    // Opening it shows its computer first.
    await computers.openOn("laptop", "l2");
    expect(app.activeRoom()).toBe("laptop");
    expect(computers.needsElsewhere()).toEqual([]);
    expect(history.pushState).toHaveBeenLastCalledWith({ afar: true }, "", "/s/l2");
  });
});

describe("a computer that removed this phone", () => {
  it("gives way to the computer left, on the home screen", async () => {
    const app = await launch(laptop, server);
    const removed = clientsOf("server")[0]!;
    removed.revoke();
    await vi.waitFor(() => expect(app.activeRoom()).toBe("laptop"));
    expect(app.remote.revoked()).toBe(false);
    expect(app.pairedComputers().map(c => c.room)).toEqual(["laptop"]);
    // Closing saves the cache, which the revoke has just removed.
    expect(removed.closed).toBe(0);
    await vi.waitFor(() => expect(history.replaceState).toHaveBeenCalledWith(null, "", "/"));
  });

  it("stays on the removed screen when it was the only one", async () => {
    const app = await launch(laptop);
    clientsOf("laptop")[0]!.revoke();
    await settle();
    expect(app.remote.revoked()).toBe(true);
    expect(app.canSwitch()).toBe(false);
    expect(history.replaceState).not.toHaveBeenCalled();
  });
});

describe("notifications", () => {
  const keyOf = (bytes: number[]) => b64urlEncode(new Uint8Array(bytes));

  /** A browser's push manager: one subscription at a time, each with its own endpoint. */
  function pushManager() {
    let count = 0;
    const manager = {
      current: undefined as { endpoint: string; key: string } | undefined,
      async getSubscription() {
        const current = manager.current;
        if (!current) return null;
        return {
          options: { applicationServerKey: b64urlDecode(current.key).slice().buffer },
          async unsubscribe() {
            manager.current = undefined;
            return true;
          },
          toJSON: () => ({ endpoint: current.endpoint, keys: { p256dh: "p256dh", auth: "auth" } }),
        };
      },
      async subscribe(options: { applicationServerKey: Uint8Array }) {
        count += 1;
        manager.current = { endpoint: `https://push.test/${count}`, key: b64urlEncode(options.applicationServerKey) };
        return manager.getSubscription();
      },
    };
    return manager;
  }

  it("follow the computer shown: the subscription moves to its key and it is told where to push", async () => {
    const push = pushManager();
    const serviceWorker = { ready: Promise.resolve({ pushManager: push }), register: async () => ({}), addEventListener() {} };
    Object.defineProperty(globalThis, "navigator", { value: { userAgent: "test", serviceWorker }, configurable: true });
    Object.assign(globalThis, {
      PushManager: class {},
      Notification: { permission: "granted", requestPermission: async () => "granted" },
    });
    fake.keys = { laptop: keyOf([1, 2, 3]), server: keyOf([4, 5, 6]) };

    const app = await launch(laptop, server);
    const notifications = await import("./notifications");
    notifications.startNotifications();
    await settle();
    await notifications.enableNotifications();
    const server1 = clientsOf("server")[0]!;
    expect(push.current?.key).toBe(fake.keys.server);
    expect(server1.pushes).toEqual(["https://push.test/1"]);

    // No call to notifications here: it follows the switch on its own.
    await app.switchComputer("laptop");
    await vi.waitFor(() => expect(clientsOf("laptop")[0]!.pushes).toEqual(["https://push.test/2"]));
    expect(push.current?.key).toBe(fake.keys.laptop);
    expect(server1.pushes).toEqual(["https://push.test/1"]);
  });
});
