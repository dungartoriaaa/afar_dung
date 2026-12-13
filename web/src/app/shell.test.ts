import { afterEach, describe, expect, it, vi } from "vitest";

import { answerNavigation, navigationChoice, standInPage, type NavigationChoice } from "../sw/navigation";
import { quietReach, RESTART_GRACE_MS } from "./quiet-reach";
import { isShellBack, watchShellBack } from "./shell-retry";

const page = (init: ResponseInit = {}) => new Response("<!doctype html><div id=root></div>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });
const json = (status: number) => new Response(JSON.stringify({ error: "starting" }), { status, headers: { "content-type": "application/json" } });
const kept = () => new Response("<!doctype html><title>kept</title>", { headers: { "content-type": "text/html" } });
const replied = (response: Response, path = "/") => Promise.resolve({ response, choice: navigationChoice(response, path) });
const standIn = () => standInPage("Reconnecting…");

afterEach(() => vi.useRealTimers());

describe("a navigation while the host restarts", () => {
  it("uses and keeps the app page the network brings", () => {
    expect(navigationChoice(page(), "/s/abc")).toEqual<NavigationChoice>({ use: "network", isKept: true });
  });

  it("never shows the relay's JSON or error answer: the kept app page answers instead", async () => {
    expect(navigationChoice(json(503), "/")).toEqual({ use: "kept" });
    expect(navigationChoice(json(200), "/settings")).toEqual({ use: "kept" });
    expect(navigationChoice(new Response("Bad gateway", { status: 502, headers: { "content-type": "text/html" } }), "/")).toEqual({ use: "kept" });
    const answer = await answerNavigation(replied(json(503)), kept(), standIn);
    expect(await answer.text()).toContain("kept");
  });

  it("shows a redirect or a file opened as a page without keeping it", () => {
    expect(navigationChoice(page(), "/privacy.html")).toEqual({ use: "network", isKept: false });
    const icon = new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
    expect(navigationChoice(icon, "/icon.svg")).toEqual({ use: "network", isKept: false });
  });

  it("answers from the kept page when the network fails", async () => {
    const answer = await answerNavigation(Promise.reject(new TypeError("offline")), kept(), standIn);
    expect(await answer.text()).toContain("kept");
  });

  it("answers from the kept page when the network is too slow", async () => {
    vi.useFakeTimers();
    const never = new Promise<{ response: Response; choice: NavigationChoice }>(() => {});
    const answer = answerNavigation(never, kept(), standIn, 4_000);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await (await answer).text()).toContain("kept");
  });

  it("with no page kept, waits for the network and shows the stand-in instead of JSON", async () => {
    const answer = await answerNavigation(replied(json(503)), undefined, standIn);
    expect(answer.headers.get("content-type")).toContain("text/html");
    const text = await answer.text();
    expect(text).toContain("Reconnecting…");
    expect(text).toContain('http-equiv="refresh"');
    expect(await (await answerNavigation(replied(page()), undefined, standIn)).text()).toContain("root");
  });

  it("escapes the words it is given", async () => {
    expect(await standInPage("<b>&").text()).toContain("&lt;b&gt;&amp;");
  });
});

describe("the app's code out of reach", () => {
  it("counts the host back only once it answers with the app page", () => {
    expect(isShellBack(page())).toBe(true);
    expect(isShellBack(json(200))).toBe(false);
    expect(isShellBack(json(503))).toBe(false);
    expect(isShellBack(undefined)).toBe(false);
  });

  it("asks every few seconds and calls back once, then stops", async () => {
    vi.useFakeTimers();
    const answers = [() => Promise.reject(new TypeError("down")), () => Promise.resolve(json(502))];
    const probe = vi.fn(() => answers.shift()?.() ?? Promise.resolve(page()));
    const onBack = vi.fn();
    watchShellBack(onBack, probe, 1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onBack).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onBack).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it("stops asking when the screen goes", async () => {
    vi.useFakeTimers();
    const probe = vi.fn(() => Promise.resolve(page()));
    const stop = watchShellBack(() => {}, probe, 1_000);
    stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(probe).not.toHaveBeenCalled();
  });
});

describe("the connection line while the relay restarts", () => {
  it("says Reconnecting for the first minute, then that the relay is out of reach", () => {
    expect(quietReach("unreachable", 1_000, 1_000 + RESTART_GRACE_MS - 1)).toBe("reconnecting");
    expect(quietReach("unreachable", 1_000, 1_000 + RESTART_GRACE_MS)).toBe("unreachable");
    expect(quietReach("unreachable", undefined, 5_000)).toBe("unreachable");
  });

  it("leaves every other state as it is", () => {
    for (const state of ["live", "reconnecting", "asleep", "offline", "elsewhere"] as const) expect(quietReach(state, 1_000, 2_000)).toBe(state);
  });
});
