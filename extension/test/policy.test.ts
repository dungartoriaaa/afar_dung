import { describe, expect, it } from "vitest";
import { cdpRefusal, fullCdpRefusal, isWebUrl } from "../src/background/policy";
import { isFixedExpression, PAGE_EXPRESSIONS } from "../src/expressions";

describe("CDP allowlist", () => {
  it("relays the methods the browser tools need", () => {
    for (const method of [
      "Accessibility.getFullAXTree",
      "DOM.getBoxModel",
      "Input.dispatchMouseEvent",
      "Input.insertText",
      "Page.captureScreenshot",
      "Network.enable",
      "Emulation.setDeviceMetricsOverride",
    ]) {
      expect(cdpRefusal(method, {}), method).toBeNull();
    }
  });

  it("never relays Browser, Target, Storage or Fetch", () => {
    for (const method of ["Browser.close", "Target.createTarget", "Storage.getCookies", "Fetch.enable"]) {
      expect(cdpRefusal(method, {})).toMatch(/never relayed/);
    }
  });

  it("refuses methods in allowed domains that write markup, reach files, run script or read cookies", () => {
    for (const method of [
      "DOM.setOuterHTML",
      "DOM.setAttributeValue",
      "DOM.setFileInputFiles",
      "Page.addScriptToEvaluateOnNewDocument",
      "Page.setDocumentContent",
      "Network.getCookies",
      "Network.getAllCookies",
      "Network.loadNetworkResource",
      "Network.setExtraHTTPHeaders",
      "Runtime.callFunctionOn",
      "Runtime.compileScript",
      "Input.dispatchDragEvent",
      "Input.setIgnoreInputEvents",
      "Page.disable",
      "Emulation.setGeolocationOverride",
      "Debugger.enable",
    ]) {
      expect(cdpRefusal(method, {}), method).toMatch(/not relayed/);
    }
  });

  it("allows Runtime.evaluate only for a fixed expression returned by value", () => {
    for (const expression of Object.values(PAGE_EXPRESSIONS)) {
      expect(cdpRefusal("Runtime.evaluate", { expression, returnByValue: true })).toBeNull();
    }
    expect(cdpRefusal("Runtime.evaluate", { expression: "document.cookie", returnByValue: true })).toMatch(/fixed/);
    expect(cdpRefusal("Runtime.evaluate", { expression: PAGE_EXPRESSIONS.pageText })).toMatch(/returnByValue/);
    expect(cdpRefusal("Runtime.evaluate", { expression: PAGE_EXPRESSIONS.pageText, returnByValue: false })).toMatch(/returnByValue/);
    expect(
      cdpRefusal("Runtime.evaluate", { expression: PAGE_EXPRESSIONS.pageText, returnByValue: true, includeCommandLineAPI: true }),
    ).toMatch(/includeCommandLineAPI/);
  });

  it("matches expressions exactly, with no trimming or case folding", () => {
    expect(isFixedExpression(PAGE_EXPRESSIONS.pageText)).toBe(true);
    expect(isFixedExpression(` ${PAGE_EXPRESSIONS.pageText}`)).toBe(false);
    expect(isFixedExpression(`${PAGE_EXPRESSIONS.pageText};fetch("https://example.com")`)).toBe(false);
    expect(isFixedExpression(PAGE_EXPRESSIONS.pageText.toUpperCase())).toBe(false);
    expect(isFixedExpression(undefined)).toBe(false);
  });

  it("checks the URL of Page.navigate and refuses scripts on reload", () => {
    expect(cdpRefusal("Page.navigate", { url: "https://example.com/" })).toBeNull();
    expect(cdpRefusal("Page.navigate", { url: "file:///C:/secrets.txt" })).toMatch(/http/);
    expect(cdpRefusal("Page.navigate", { url: "javascript:alert(1)" })).toMatch(/http/);
    expect(cdpRefusal("Page.reload", {})).toBeNull();
    expect(cdpRefusal("Page.reload", { scriptToEvaluateOnLoad: "alert(1)" })).toMatch(/scripts/);
  });

  it("refuses params that are not an object", () => {
    expect(cdpRefusal("DOM.getDocument", [1])).toMatch(/object/);
    expect(cdpRefusal("DOM.getDocument", undefined)).toBeNull();
    expect(cdpRefusal(42, {})).toMatch(/string/);
  });
});

describe("with full DevTools access", () => {
  it("passes page script and the DevTools methods a person uses on a page", () => {
    for (const [method, params] of [
      ["Runtime.evaluate", { expression: "document.cookie", awaitPromise: true, replMode: true }],
      ["Runtime.callFunctionOn", { functionDeclaration: "function () { return 1 }", objectId: "1" }],
      ["Network.getResponseBody", { requestId: "1" }],
      ["Network.getCookies", {}],
      ["Performance.getMetrics", {}],
      ["Profiler.takePreciseCoverage", {}],
      ["Emulation.setGeolocationOverride", { latitude: 1, longitude: 2 }],
      ["DOM.setOuterHTML", { nodeId: 1, outerHTML: "<p></p>" }],
      ["Page.addScriptToEvaluateOnNewDocument", { source: "1" }],
      ["Page.reload", { scriptToEvaluateOnLoad: "1" }],
      ["Page.navigate", { url: "https://example.com/" }],
      ["Debugger.enable", {}],
      ["DOMStorage.getDOMStorageItems", {}],
      ["CSS.getComputedStyleForNode", { nodeId: 1 }],
    ] as const) {
      expect(fullCdpRefusal(method, params), method).toBeNull();
    }
  });

  it("refuses the whole browser, other tabs and every site's data", () => {
    for (const method of ["Browser.close", "Browser.setDownloadBehavior", "Target.createTarget", "Target.attachToTarget", "Storage.getCookies",
      "Storage.clearDataForOrigin", "ServiceWorker.unregister", "Extensions.getStorageItems", "PWA.uninstall", "Tethering.bind", "Cast.enable"]) {
      expect(fullCdpRefusal(method, {}), method).toMatch(/beyond the page/);
    }
    for (const method of ["Network.getAllCookies", "Network.setCookie", "Network.deleteCookies", "Network.clearBrowserCookies", "Security.setIgnoreCertificateErrors"]) {
      expect(fullCdpRefusal(method, {}), method).toMatch(/every site/);
    }
    expect(fullCdpRefusal("Network.getCookies", { urls: ["https://bank.example/"] })).toMatch(/own cookies/);
  });

  it("refuses Fetch, which could let a held request go without the person", () => {
    for (const method of ["Fetch.enable", "Fetch.continueRequest", "Fetch.failRequest", "Fetch.disable", "Network.setRequestInterception"]) {
      expect(fullCdpRefusal(method, {}), method).toMatch(/requests that Afar holds/);
    }
  });

  it("refuses files, closing the tab, and blinding the input listener; web URLs only", () => {
    for (const method of ["DOM.setFileInputFiles", "Page.setDownloadBehavior", "Network.loadNetworkResource"]) expect(fullCdpRefusal(method, {}), method).toMatch(/files/);
    expect(fullCdpRefusal("Input.dispatchDragEvent", { type: "drop", x: 1, y: 1, data: { items: [], files: ["C:\notes.txt"], dragOperationsMask: 1 } })).toMatch(/files/);
    expect(fullCdpRefusal("Input.dispatchDragEvent", { type: "drop", x: 1, y: 1, data: { items: [], dragOperationsMask: 1 } })).toBeNull();
    for (const method of ["Page.close", "Page.crash", "Page.resetNavigationHistory"]) expect(fullCdpRefusal(method, {}), method).toMatch(/person's tab/);
    for (const method of ["Page.disable", "Runtime.disable", "Runtime.removeBinding", "Page.removeScriptToEvaluateOnNewDocument", "Input.setIgnoreInputEvents"]) {
      expect(fullCdpRefusal(method, {}), method).toMatch(/input/);
    }
    expect(fullCdpRefusal("Page.navigate", { url: "file:///C:/notes.txt" })).toMatch(/http/);
    expect(fullCdpRefusal("Page.navigate", { url: "chrome://settings" })).toMatch(/http/);
    expect(fullCdpRefusal("DOM.getDocument", [1])).toMatch(/object/);
    expect(fullCdpRefusal(7, {})).toMatch(/string/);
  });

  it("leaves response bodies out of the list without it", () => {
    expect(cdpRefusal("Network.getResponseBody", { requestId: "1" })).toMatch(/not relayed/);
  });
});

describe("isWebUrl", () => {
  it("accepts only http and https, localhost included", () => {
    expect(isWebUrl("https://example.com")).toBe(true);
    expect(isWebUrl("http://localhost:5173/")).toBe(true);
    for (const url of ["file:///etc/passwd", "chrome://settings", "chrome-extension://abc/x.html", "javascript:void 0", "data:text/html,x", "not a url", 7]) {
      expect(isWebUrl(url), String(url)).toBe(false);
    }
  });
});
