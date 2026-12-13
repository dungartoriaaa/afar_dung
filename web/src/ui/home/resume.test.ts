import { createRoot, createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Conversation, OpenResult } from "../../model/types";

const answers: ((result: OpenResult) => void)[] = [];
const resumeSession = vi.fn((..._args: unknown[]) => new Promise<OpenResult>(resolve => answers.push(resolve)));
let listed: Conversation[] = [];

vi.mock("../../app/remote", () => ({
  remote: {
    conversations: () => ({ status: "ready", conversations: listed }),
    foundConversations: () => ({ status: "idle", conversations: [] }),
    projects: () => ({ status: "ready", projects: [], parents: [], home: { path: "/home/dev", canOpen: false } }),
    connection: () => "live",
    loadConversations: () => undefined,
    loadProjects: () => undefined,
    resumeSession: (...args: unknown[]) => resumeSession(...args),
  },
}));

const { resumeControls } = await import("./resume");

const CART: Conversation = { sessionId: "c-cart", title: "Fix the cart", folder: "~/code/shop", path: "/home/dev/code/shop", usedAt: 1, isTrusted: true };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function controls(conversation: Conversation = CART) {
  listed = [conversation];
  const given: string[] = [];
  return createRoot(dispose => {
    const [opening] = createSignal(undefined);
    const resume = resumeControls({ sessionId: conversation.sessionId, session: () => undefined, opening, onGiveBack: text => given.push(text) });
    return { resume, given, dispose };
  });
}

describe("a thread whose session is not running", () => {
  beforeEach(() => {
    resumeSession.mockClear();
    answers.length = 0;
  });

  it("wakes it once per view on the first keystroke, with nothing sent, and shows since when", async () => {
    const { resume, dispose } = controls();
    expect(resume.isClosed()).toBe(true);
    resume.wake();
    resume.wake();
    expect(resumeSession).toHaveBeenCalledTimes(1);
    expect(resumeSession.mock.calls[0]!.slice(1).every(arg => arg === undefined)).toBe(true);
    expect(resume.wakingSince()).toBeTypeOf("number");
    answers[0]!({ sessionId: CART.sessionId });
    await tick();
    expect(resume.refusal()).toBeUndefined();
    dispose();
  });

  it("leaves a conversation that needs a question first to the send, and never wakes one that may run outside Afar", () => {
    for (const conversation of [{ ...CART, isTrusted: false }, { ...CART, folder: "~", path: "/home/dev" }, { ...CART, isActive: true }]) {
      const { resume, dispose } = controls(conversation);
      resume.wake();
      dispose();
    }
    expect(resumeSession).not.toHaveBeenCalled();
  });

  it("says why when the computer cannot wake it, but leaves the trust question to the send", async () => {
    const late = controls();
    late.resume.wake();
    answers[0]!({ reason: "desktop-late" });
    await tick();
    expect(late.resume.refusal()).toBe("desktop-late");
    expect(late.resume.wakingSince()).toBeUndefined();
    late.dispose();
    const asks = controls();
    asks.resume.wake();
    answers[1]!({ reason: "not-trusted" });
    await tick();
    expect(asks.resume.refusal()).toBeUndefined();
    asks.dispose();
  });

  it("sends a message typed while it wakes as its own ask, with its photos and files", async () => {
    const { resume, given, dispose } = controls();
    resume.wake();
    const file = { id: "f1", name: "notes.zip", size: 3, type: "application/zip" } as never;
    const sent = resume.send("Carry on", [], [file]);
    expect(resumeSession).toHaveBeenCalledTimes(2);
    expect(resumeSession.mock.calls[1]).toEqual([CART, undefined, "Carry on", undefined, { photos: [], files: [file] }]);
    // A second send before the first is answered goes back to the field.
    await resume.send("And this");
    expect(given).toEqual(["And this"]);
    answers[0]!({ sessionId: CART.sessionId });
    answers[1]!({ sessionId: CART.sessionId });
    await sent;
    expect(given).toEqual(["And this"]);
    dispose();
  });

  it("gives the text back when the computer refuses what was sent", async () => {
    const { resume, given, dispose } = controls();
    const sent = resume.send("Carry on");
    answers[0]!({ reason: "desktop-unknown" });
    await sent;
    expect(given).toEqual(["Carry on"]);
    expect(resume.refusal()).toBe("desktop-unknown");
    dispose();
  });

  it("wakes and sends a Claude Desktop conversation with no question, in the home folder or written lately too", async () => {
    const desktop = { ...CART, folder: "~", path: "/home/dev", isTrusted: false, isActive: true, isDesktop: true };
    const { resume, dispose } = controls(desktop);
    expect(resume.isReadOnly()).toBe(false);
    expect(resume.isActive()).toBe(false);
    resume.wake();
    expect(resumeSession).toHaveBeenCalledTimes(1);
    const sent = resume.send("Carry on");
    expect(resume.asking()).toBeUndefined();
    expect(resumeSession.mock.calls[1]).toEqual([desktop, undefined, "Carry on", undefined, undefined]);
    answers[0]!({ sessionId: desktop.sessionId });
    answers[1]!({ sessionId: desktop.sessionId });
    await sent;
    dispose();
  });
});
