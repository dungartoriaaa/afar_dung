import { describe, expect, it } from "vitest";

import { RENDERED_MOST, renderMarkdown } from "./markdown";

/**
 * Every element innerHTML would create, in order. Escaped text holds no "<",
 * so each "<name" left in the output, closed or not, starts an element.
 */
function elements(html: string): string[] {
  return [...html.matchAll(/<([a-z][a-z0-9-]*)/gi)].map(match => match[1]!.toLowerCase());
}

describe("renderMarkdown", () => {
  it("keeps markup out of text that follows an escaped raw tag", () => {
    for (const tag of ["code", "pre", "kbd", "script"]) {
      const html = renderMarkdown(`Done. <${tag}> <img src=x onerror="alert(1)"`);
      expect(elements(html)).toEqual(["p"]);
      expect(html).toContain("&lt;img");
    }
  });

  it("shows raw HTML as text", () => {
    const html = renderMarkdown('<b onclick="x()">bold</b> and <iframe src="https://example.com"></iframe>');
    expect(elements(html)).toEqual(["p"]);
  });

  it("still renders ordinary markdown", () => {
    const html = renderMarkdown("Some **bold**, `code` & [a link](https://example.com) or [bad](javascript:alert(1))");
    expect(elements(html)).toEqual(["p", "strong", "code", "a"]);
    expect(html).toContain("&amp;");
    expect(html).not.toContain("javascript:");
  });

  it("gives a code block a header with its language and the copy button above the code, and keeps its text escaped, also while it streams", () => {
    const html = renderMarkdown("```ts\nif (a < b) run();\n```");
    expect(html).not.toContain(" style=");
    // The button sits in the header, never over the code, so a long line cannot run under it.
    expect(elements(html).slice(0, 4)).toEqual(["div", "div", "span", "button"]);
    expect(elements(html).slice(-2)).toEqual(["pre", "code"]);
    expect(html).toContain('<span class="md-lang">ts</span>');
    expect(html).toContain('class="language-ts"');
    expect(html).toContain("a &lt; b");
    expect(html).toContain('class="md-copy" data-copy');
    const streaming = renderMarkdown("```\nnpm test", true);
    expect(elements(streaming).slice(-2)).toEqual(["pre", "code"]);
    expect(streaming).toContain('<span class="md-lang"></span>');
    expect(renderMarkdown('```"><img\nx\n```')).not.toContain("<img");
  });

  it("marks a file path written as code for copying, and leaves other code alone", () => {
    const html = renderMarkdown("Edit `src/cart.ts`, then call `applyCoupon`.");
    expect(html).toContain('<code class="md-path" data-copy>src/cart.ts</code>');
    expect(html).toContain("<code>applyCoupon</code>");
    expect(renderMarkdown('`a/"b`')).toContain("<code>a/&quot;b</code>");
  });

  it("puts a table in a box of its own, keeps a column's alignment and escapes what its cells hold", () => {
    const html = renderMarkdown("| Task | Due |\n|---|:---:|\n| `a` <b>x</b> | 11:00 |\n");
    expect(elements(html)).toEqual(["div", "table", "thead", "tr", "th", "th", "tbody", "tr", "td", "code", "td"]);
    expect(html).toMatch(/^<div class="md-table"><table>/);
    expect(html).toContain('<th align="center" class="md-short">Due</th>');
    expect(html).toContain('<td align="center" class="md-short">11:00</td>');
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(renderMarkdown("| A |\n|---|\n").match(/<\/?tbody/g)).toBeNull();
  });

  it("keeps a column of short cells on one line and lets a column with a long cell wrap", () => {
    const html = renderMarkdown("| Việc | Tiến độ | Hạn |\n|---|---|---|\n| Bảng và đoạn suy nghĩ giống Desktop | đã sửa 18 file | 11:00 |\n| Kết nối nhanh | mới bắt đầu | 11:45 |\n");
    expect(html).toContain("<th>Việc</th>");
    expect(html).toContain('<th class="md-short">Tiến độ</th><th class="md-short">Hạn</th>');
    expect(html).toContain('<td>Kết nối nhanh</td><td class="md-short">mới bắt đầu</td><td class="md-short">11:45</td>');
  });

  it("closes an open span while streaming", () => {
    expect(elements(renderMarkdown("Half **bold", true))).toEqual(["p", "strong"]);
  });

  it("shows no raw ** while a bold span streams in up to a space, or has only just opened", () => {
    const atSpace = renderMarkdown("New hero: **Ship the page ", true);
    expect(elements(atSpace)).toEqual(["p", "strong"]);
    expect(atSpace).not.toContain("**");
    const opened = renderMarkdown("New hero: ** ", true);
    expect(elements(opened)).toEqual(["p"]);
    expect(opened).not.toContain("*");
  });
});

describe("renderMarkdown's memory", () => {
  it("gives a finished reply the same HTML again without parsing it twice", () => {
    const source = "A reply with `code` kept once.";
    expect(renderMarkdown(source)).toBe(renderMarkdown(source));
  });

  it("keeps at most RENDERED_MOST replies, and never a streaming one", () => {
    for (let i = 0; i <= RENDERED_MOST; i++) renderMarkdown(`reply ${i}`);
    expect(renderMarkdown("**open", true)).toContain("<strong>");
    expect(renderMarkdown("reply 0")).toContain("reply 0");
  });
});
