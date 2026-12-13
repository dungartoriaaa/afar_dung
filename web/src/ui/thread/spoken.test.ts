import { describe, expect, it } from "vitest";

import { spokenLanguage, spokenPieces } from "./spoken";

describe("spokenPieces", () => {
  it("says an answer's words without its marks, code blocks, addresses and pictures", () => {
    const answer = [
      "## Fixed the **total**", "", "The coupon in `cart.ts` ran twice. See [the test](https://example.com/a).", "",
      "```ts", "const total = 1;", "```", "", "- run `npm test`", "- open https://www.example.com/cart?x=1", "", "![shot](a.png)", "",
      "| File | Lines |", "| --- | --- |", "| cart.ts | 12 |",
    ].join("\n");
    expect(spokenPieces(answer)).toEqual([
      "Fixed the total", "The coupon in cart.ts ran twice. See the test.", "run npm test", "open example.com", "File, Lines", "cart.ts, 12",
    ]);
  });

  it("cuts a long text into short pieces and loses no word", () => {
    const sentence = "One two three four five six seven eight nine ten. ";
    const endless = "word ".repeat(120).trim();
    for (const text of [sentence.repeat(20), endless, "ねこ".repeat(300), "これは文です。".repeat(60)]) {
      const pieces = spokenPieces(text);
      expect(Math.max(...pieces.map(piece => piece.length))).toBeLessThanOrEqual(200);
      expect(pieces.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
    }
  });

  it("has nothing to say for an answer that is only code", () => {
    expect(spokenPieces("```sh\nnpm test\n```")).toEqual([]);
  });
});

describe("spokenLanguage", () => {
  it("follows the text's own letters, and the app's language where they do not tell", () => {
    expect(spokenLanguage("Đã sửa lỗi giỏ hàng, bạn thử lại nhé.", "en")).toBe("vi");
    expect(spokenLanguage("修好了购物车的错误。", "en")).toBe("zh-CN");
    expect(spokenLanguage("カートのエラーを直しました。", "en")).toBe("ja");
    expect(spokenLanguage("장바구니 오류를 고쳤습니다.", "en")).toBe("ko");
    expect(spokenLanguage("Listo, el carrito funciona.", "es")).toBe("es");
    expect(spokenLanguage("Fixed the cart.", "vi")).toBe("en");
    expect(spokenLanguage("I asked Nguyễn about the cart and the coupon code, and the total is right again now.", "en")).toBe("en");
  });
});
