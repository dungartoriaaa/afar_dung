import { describe, expect, it } from "vitest";
import en from "../_locales/en/messages.json";
import type { PopupSession, PopupState } from "../src/messages";
import { groupColor, host, sessionName, tabView } from "../src/popup/view";

const fix: PopupSession = { id: "s-1", title: "Fix checkout", color: "blue", tabs: 2 };
const pricing: PopupSession = { id: "s-2", title: "Pricing check", color: "green", tabs: 1 };
const ready = { tabId: 7, web: true, handedOver: false, borrowed: false, controlled: false, paused: false };

function state(tab: Partial<typeof ready> | undefined, sessions: PopupSession[] = [fix]): PopupState {
  return { connected: true, sessions, borrowed: 0, fullDevtools: true, careful: { on: false, sites: [], actions: [] }, tab: tab && { ...ready, ...tab } };
}

describe("this tab in the popup", () => {
  it("offers a web tab Claude does not have, showing its host and no note", () => {
    expect(tabView(state({}))).toEqual({ note: null, icon: "globe", tone: "neutral", action: "handOver", choices: [] });
  });

  it("asks which session gets it only when several share the profile", () => {
    expect(tabView(state({}, [fix, pricing]))?.choices).toEqual([fix, pricing]);
    expect(tabView(state({}, []))?.choices).toEqual([]);
  });

  it("offers to hand a paused tab back to the session that had it, without a choice", () => {
    const view = tabView(state({ controlled: true, borrowed: true, paused: true }, [fix, pricing]));
    expect(view).toEqual({ note: "pausedNote", icon: "pause-circle", tone: "warn", action: "handBack", choices: [] });
  });

  it("says what Claude has, with no action, once the tab is Claude's", () => {
    expect(tabView(state({ controlled: true, handedOver: true }))).toMatchObject({ note: "handedOver", tone: "accent", action: null });
    expect(tabView(state({ controlled: true, borrowed: true }))).toMatchObject({ note: "inUse", tone: "accent", action: null });
    expect(tabView(state({ controlled: true }, [fix, pricing]))).toMatchObject({ note: "inClaudeGroup", tone: "accent", action: null, choices: [] });
  });

  it("explains that pages off the web cannot be used, with no action", () => {
    expect(tabView(state({ web: false }, [fix, pricing]))).toEqual({ note: "notWeb", icon: "prohibit", tone: "neutral", action: null, choices: [] });
  });

  it("hides the section when the worker knows no tab", () => {
    expect(tabView(state(undefined))).toBeNull();
  });

  it("only names messages that exist", () => {
    const flags = [false, true];
    for (const web of flags) for (const controlled of flags) for (const paused of flags) for (const handedOver of flags) for (const borrowed of flags) {
      const view = tabView(state({ web, controlled, paused, handedOver, borrowed }));
      for (const key of [view?.note, view?.action]) if (key) expect(en, key).toHaveProperty(key);
    }
  });
});

describe("popup labels", () => {
  it("shows the host of web pages only", () => {
    expect(host("https://shop.example.com:8443/cart?id=1")).toBe("shop.example.com:8443");
    expect(host("http://localhost:5173/")).toBe("localhost:5173");
    expect(host("chrome://settings/")).toBe("");
    expect(host("not a url")).toBe("");
    expect(host(undefined)).toBe("");
  });

  it("names a session by its own title, or Claude when it has none", () => {
    expect(sessionName(fix)).toBe("Fix checkout");
    expect(sessionName({ ...fix, title: "   " })).toBe("Claude");
  });

  it("draws Chrome's group colours from the stylesheet, grey for anything else", () => {
    expect(groupColor("blue")).toBe("var(--group-blue)");
    expect(groupColor("magenta")).toBe("var(--group-grey)");
    expect(groupColor(undefined)).toBe("var(--group-grey)");
  });
});
