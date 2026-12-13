import { describe, expect, it } from "vitest";

import styles from "./new-session.css?raw";

describe("new-session menu layout", () => {
  const phoneLine = ".newthread .status-line:not(.is-desk)";

  function declarations(selector: string): string {
    const rules = styles.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g);
    for (const [, name, body] of rules) {
      if (name?.trim() === selector) return body ?? "";
    }
    return "";
  }

  it("uses the whole wrapping line as the phone menu's containing block", () => {
    expect(declarations(phoneLine)).toMatch(/\bposition:\s*relative\s*;/);
    expect(declarations(`${phoneLine} .status-anchor`)).toMatch(/\bposition:\s*static\s*;/);
  });

  it("keeps both horizontal edges inset from the phone line", () => {
    const menu = declarations(`${phoneLine} .choice-menu`);
    expect(menu).toMatch(/\bright:\s*4px\s*;/);
    expect(menu).toMatch(/\bmax-width:\s*calc\(100%\s+-\s+8px\)\s*;/);
  });
});
