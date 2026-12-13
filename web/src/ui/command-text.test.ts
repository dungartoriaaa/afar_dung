import { describe, expect, it } from "vitest";

import { de } from "../i18n/de";
import { en } from "../i18n/en";
import { es } from "../i18n/es";
import { fr } from "../i18n/fr";
import { ja } from "../i18n/ja";
import { ko } from "../i18n/ko";
import { ptBR } from "../i18n/pt-BR";
import { vi } from "../i18n/vi";
import { zhCN } from "../i18n/zh-CN";
import { splitCommand } from "./command-text";

describe("a sentence that names a command", () => {
  it("splits around the command, wherever the language puts it", () => {
    expect(splitCommand("In Claude Code on your computer, type /afar", "/afar")).toEqual(["In Claude Code on your computer, type ", "/afar", ""]);
    expect(splitCommand("パソコンのClaude Codeで/afarと入力", "/afar")).toEqual(["パソコンのClaude Codeで", "/afar", "と入力"]);
  });

  it("leaves a sentence without it alone", () => {
    expect(splitCommand("Tap Scan code", "/afar")).toBeUndefined();
  });

  it("finds the command in the first welcome step of every language, on a phone and on a computer", () => {
    for (const messages of [en, vi, zhCN, ja, ko, es, ptBR, de, fr]) {
      for (const key of ["welcome.step1", "welcome.step1Computer"] as const) {
        expect(splitCommand(messages[key], "/afar"), messages[key]).toBeDefined();
      }
    }
  });

  it("says your phone on a computer, where the phone is another device, in the steps that name it", () => {
    for (const messages of [en, es, ptBR, de, fr]) {
      for (const key of ["welcome.step1Computer", "welcome.step2Computer", "welcome.step3Computer"] as const) {
        expect(messages[key], messages[key]).not.toMatch(/this phone|este (teléfono|celular)|dieses Handy|ce téléphone/);
      }
    }
    expect(vi["welcome.step3Computer"]).not.toContain("điện thoại này");
    expect(ja["welcome.step3Computer"]).not.toContain("この");
    expect(ko["welcome.step3Computer"]).not.toContain("이 휴대폰");
    expect(zhCN["welcome.step3Computer"]).not.toContain("这部");
  });
});
