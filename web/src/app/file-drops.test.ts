import { describe, expect, it } from "vitest";

import { guardFileDrops } from "./file-drops";

function drag(type: "dragover" | "drop", types: string[]) {
  const event = new Event(type, { cancelable: true });
  const dataTransfer = { types, dropEffect: "copy" };
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  return { event, dataTransfer };
}

describe("a file dragged onto the app", () => {
  it("is never left to the browser to open, where no screen takes it", () => {
    const target = new EventTarget();
    guardFileDrops(target);
    const over = drag("dragover", ["Files"]);
    target.dispatchEvent(over.event);
    expect(over.event.defaultPrevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe("none");
    const dropped = drag("drop", ["Files"]);
    target.dispatchEvent(dropped.event);
    expect(dropped.event.defaultPrevented).toBe(true);
  });

  it("is left to the screen that takes it, and text drags are left alone", () => {
    const target = new EventTarget();
    // A screen's own handler claims the drop first.
    target.addEventListener("dragover", e => e.preventDefault());
    guardFileDrops(target);
    const over = drag("dragover", ["Files"]);
    target.dispatchEvent(over.event);
    expect(over.dataTransfer.dropEffect).toBe("copy");
    const text = drag("drop", ["text/plain"]);
    const bare = new EventTarget();
    guardFileDrops(bare);
    bare.dispatchEvent(text.event);
    expect(text.event.defaultPrevented).toBe(false);
  });
});
