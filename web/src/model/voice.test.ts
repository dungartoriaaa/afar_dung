import { expect, it } from "vitest";

import { insertSpoken, isSettingUp, voiceFailure } from "./voice";

const into = (draft: string, spoken: string) => {
  const caret = draft.indexOf("|");
  const next = insertSpoken(draft.replace("|", ""), caret, caret, spoken);
  return `${next.draft.slice(0, next.caret)}|${next.draft.slice(next.caret)}`;
};

it("puts spoken words where the caret is, a space from the words around them", () => {
  expect(into("|", "Run the tests.")).toBe("Run the tests.|");
  expect(into("Please|", "run the tests.")).toBe("Please run the tests.|");
  expect(into("Please | again", "run them")).toBe("Please run them| again");
  expect(into("Please |again", "run them")).toBe("Please run them| again");
  expect(into("Run it|, then stop", "twice")).toBe("Run it twice|, then stop");
  expect(into("First line\n|", "Second line")).toBe("First line\nSecond line|");
});

it("adds no space in Chinese and Japanese, and takes the place of what is selected", () => {
  expect(into("你好。|", "再见。")).toBe("你好。再见。|");
  expect(into("テスト|して", "を実行")).toBe("テストを実行|して");
  expect(insertSpoken("Run the old tests", 8, 11, "new")).toEqual({ draft: "Run the new tests", caret: 11 });
});

it("reads a reason this device does not know as a plain failure", () => {
  expect(voiceFailure("no-space")).toBe("no-space");
  expect(voiceFailure("from-a-newer-afar")).toBe("failed");
  expect(voiceFailure(undefined)).toBe("failed");
  expect([undefined, { step: "asking" }, { step: "unpacking" }, { step: "ready" }, { step: "failed", reason: "offline" }].map(s => isSettingUp(s as never)))
    .toEqual([false, true, true, false, false]);
});
