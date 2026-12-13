import { afterEach, describe, expect, it, vi } from "vitest";

import { appHome, closeAppHome, noteAppHome } from "./app-home";
import type { PairedComputer } from "./device-store";
import { checkMove } from "./relay-move";

const room = "b".repeat(32);
const here = "https://afar-app.example.workers.dev";

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the new address after a move to a relay that serves the app", () => {
  it("is offered only for a relay at another origin's root that serves the app, until closed", () => {
    noteAppHome(room, "https://machine.tailnet.ts.net", true, here);
    expect(appHome(room)).toBe("https://machine.tailnet.ts.net");
    closeAppHome(room);
    expect(appHome(room)).toBeUndefined();
    for (const [relay, serves] of [
      ["https://machine.tailnet.ts.net", false],
      [here, true],
      ["https://proxy.example/afar", true],
      ["not a url", true],
    ] as const) {
      noteAppHome(room, relay, serves, here);
      expect(appHome(room), relay).toBeUndefined();
    }
  });

  it("a later move to a relay without the app forgets the older address", () => {
    noteAppHome(room, "https://machine.tailnet.ts.net", true, here);
    noteAppHome(room, "https://plain.example", false, here);
    expect(appHome(room)).toBeUndefined();
  });

  it("is noted when the checked move's relay says it serves the app", async () => {
    const paired = { room, relay: here, deviceId: "phone", deviceToken: "old", computer: "DEV" } as PairedComputer;
    vi.stubGlobal("fetch", async (url: string) => Response.json(url.endsWith("/v1/info")
      ? { afar: 1, version: "0.1.0", origins: [here], app: { version: "0.0.0", build: "abc1234" } }
      : { messages: [], notices: [] }));
    expect(await checkMove(paired, "https://machine.tailnet.ts.net", "fresh")).toBe(true);
    expect(appHome(room)).toBe("https://machine.tailnet.ts.net");
  });
});
