import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAIM_MS, IN_USE_MS, TabUse } from "../src/background/tab-use";
import { FakeChrome } from "./fake-chrome";
import { advance, flush } from "./harness";

// Which tabs the person used (tab-use.ts): their switches count, Claude's own
// never do, and a mark lasts 10 seconds.

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function watching(fake: FakeChrome): Promise<TabUse> {
  const tabUse = new TabUse(fake.api);
  tabUse.start();
  await flush();
  return tabUse;
}

describe("Claude's own switches", () => {
  it("bringing a claimed tab and its window to the front marks neither it nor the tab it covers", async () => {
    const fake = new FakeChrome();
    const mine = fake.addTab({ url: "https://mail.example.com/", active: true, windowId: 1 });
    const claude = fake.addTab({ url: "https://example.com/", windowId: 2 });
    const tabUse = await watching(fake);
    tabUse.claim(claude.id, 2);
    await fake.tabs.update(claude.id, { active: true });
    await fake.windows.update(2, { focused: true });
    expect(tabUse.closeRefusal(claude.id)).toBeNull();
    expect(tabUse.closeRefusal(mine.id)).toBeNull();
    expect(await tabUse.focusRefusal(claude.id, 2)).toBeNull();

    // Once the claim has run out, the person coming back is theirs: both tabs count.
    await advance(CLAIM_MS);
    fake.personFocuses(1);
    expect(tabUse.closeRefusal(mine.id)).toMatch(/last 10 seconds/);
    expect(tabUse.closeRefusal(claude.id)).toMatch(/last 10 seconds/);
  });

  it("a tab opened in front is Claude's even when Chrome told of the switch before its id was known", async () => {
    const fake = new FakeChrome();
    fake.addTab({ url: "https://mail.example.com/", active: true });
    const tabUse = await watching(fake);
    const opened = await fake.tabs.create({ url: "https://example.com/", active: true });
    tabUse.claimOpened(opened.id!, opened.windowId);
    expect(tabUse.closeRefusal(opened.id!)).toBeNull();
    expect(await tabUse.focusRefusal(opened.id!, opened.windowId)).toBeNull();
  });
});

describe("the person's use", () => {
  it("lasts 10 seconds, and a closed tab is forgotten", async () => {
    const fake = new FakeChrome();
    const tab = fake.addTab({ url: "https://mail.example.com/" });
    const tabUse = await watching(fake);
    tabUse.used(tab.id);
    await advance(IN_USE_MS - 1);
    expect(tabUse.closeRefusal(tab.id)).not.toBeNull();
    await advance(1);
    expect(tabUse.closeRefusal(tab.id)).toBeNull();
    tabUse.used(tab.id);
    tabUse.forget(tab.id);
    expect(tabUse.closeRefusal(tab.id)).toBeNull();
  });

  it("leaving Chrome for another app marks nothing; coming back marks the tab in front", async () => {
    const fake = new FakeChrome();
    const front = fake.addTab({ url: "https://mail.example.com/", active: true });
    const tabUse = await watching(fake);
    fake.personFocuses(-1);
    expect(tabUse.closeRefusal(front.id)).toBeNull();
    fake.personFocuses(1);
    expect(tabUse.closeRefusal(front.id)).not.toBeNull();
  });

  it("refuses to cover the front tab of the focused window as Chrome reports it now, even one it never saw come to the front", async () => {
    const fake = new FakeChrome();
    const tabUse = await watching(fake);
    const front = fake.addTab({ url: "https://mail.example.com/", active: true, windowId: 1 });
    const target = fake.addTab({ url: "https://example.com/", windowId: 4 });
    tabUse.used(front.id);
    expect(await tabUse.focusRefusal(target.id, 4)).toMatch(`tab ${front.id} in the last 10 seconds`);
    fake.personFocuses(-1);
    expect(await tabUse.focusRefusal(target.id, 4)).toBeNull();
  });
});
