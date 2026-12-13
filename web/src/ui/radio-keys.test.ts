import { expect, it } from "vitest";
import { nextRadio } from "./radio-keys";

it("moves through enabled radios in both directions and wraps at either end", () => {
  const radios = ["first", "middle", "last"];
  expect(nextRadio("ArrowRight", radios, "middle")).toBe("last");
  expect(nextRadio("ArrowDown", radios, "last")).toBe("first");
  expect(nextRadio("ArrowUp", radios, "first")).toBe("last");
  expect(nextRadio("ArrowLeft", radios, "last")).toBe("middle");
});

it("leaves text fields, activation and Tab alone", () => {
  expect(nextRadio("ArrowDown", ["radio"], "input")).toBeUndefined();
  expect(nextRadio("Tab", ["radio"], "radio")).toBeUndefined();
  expect(nextRadio("Enter", ["radio"], "radio")).toBeUndefined();
  expect(nextRadio("ArrowUp", [], "input")).toBeUndefined();
});
