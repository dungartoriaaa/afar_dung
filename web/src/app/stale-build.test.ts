import { describe, expect, it } from "vitest";
import { assetAnswer, isAppPage } from "../sw/assets";
import { shouldReload } from "./stale-build";

function memory(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

describe("an asset gone after a deploy", () => {
  it("is answered as missing and never kept when the host sends the app page instead", () => {
    const page = new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    expect(isAppPage(page)).toBe(true);
    const { response, isKept } = assetAnswer(page);
    expect(response.status).toBe(404);
    expect(isKept).toBe(false);
  });

  it("keeps a real asset and passes an error through without keeping it", () => {
    const script = new Response("export {}", { status: 200, headers: { "content-type": "text/javascript" } });
    expect(assetAnswer(script)).toEqual({ response: script, isKept: true });
    const failed = new Response(null, { status: 503 });
    expect(assetAnswer(failed)).toEqual({ response: failed, isKept: false });
  });
});

describe("a page from the build before", () => {
  it("reloads once, and not again within a minute", () => {
    const storage = memory();
    expect(shouldReload(storage, 1_000_000)).toBe(true);
    expect(shouldReload(storage, 1_030_000)).toBe(false);
    expect(shouldReload(storage, 1_061_000)).toBe(true);
  });

  it("does not reload when storage is unavailable", () => {
    const broken = { getItem: () => { throw new Error("private mode"); }, setItem: () => undefined };
    expect(shouldReload(broken, 1)).toBe(false);
  });
});
