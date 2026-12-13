import { describe, expect, it } from "vitest";
import de from "../_locales/de/messages.json";
import en from "../_locales/en/messages.json";
import es from "../_locales/es/messages.json";
import fr from "../_locales/fr/messages.json";
import ja from "../_locales/ja/messages.json";
import ko from "../_locales/ko/messages.json";
import ptBR from "../_locales/pt_BR/messages.json";
import vi from "../_locales/vi/messages.json";
import zhCN from "../_locales/zh_CN/messages.json";
import manifest from "../manifest.json";
import pkg from "../package.json";
import readme from "../README.md?raw";
import popupHtml from "../src/popup/popup.html?raw";
import popupScript from "../src/popup/popup.ts?raw";

/** Chrome's extension ID: the first 16 bytes of SHA-256 of the public key, hex mapped to a-p. */
async function extensionId(base64Key: string): Promise<string> {
  const der = Uint8Array.from(atob(base64Key), (c) => c.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", der));
  return [...digest.subarray(0, 16)]
    .flatMap((byte) => [byte >> 4, byte & 15])
    .map((nibble) => String.fromCharCode(97 + nibble))
    .join("");
}

describe("manifest", () => {
  it("asks for exactly the five permissions, no host access and no content scripts", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.minimum_chrome_version).toBe("125");
    expect([...manifest.permissions].sort()).toEqual(["debugger", "nativeMessaging", "storage", "tabGroups", "tabs"]);
    for (const key of ["host_permissions", "optional_permissions", "optional_host_permissions", "content_scripts", "externally_connectable", "web_accessible_resources"]) {
      expect(manifest, key).not.toHaveProperty(key);
    }
  });

  it("matches the package version", () => {
    expect(manifest.version).toBe(pkg.version);
  });

  it("carries a public key whose extension ID is the one the README gives", async () => {
    const id = await extensionId(manifest.key);
    expect(id).toMatch(/^[a-p]{32}$/);
    expect(readme).toContain(id);
  });
});

interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

/** The phone app's nine languages, in Chrome's folder names. */
const locales: Record<string, Record<string, Message>> = { en, vi, zh_CN: zhCN, ja, ko, es, pt_BR: ptBR, de, fr };

/** A message's $NAME$ slots and what each is filled from. */
function slots({ message, placeholders = {} }: Message): string[] {
  const named = [...message.matchAll(/\$(\w+)\$/g)].map((match) => `${(match[1] ?? "").toLowerCase()}=${placeholders[(match[1] ?? "").toLowerCase()]?.content}`);
  return [...named, ...Object.keys(placeholders).map((name) => `declared:${name}`)].sort();
}

describe("locales", () => {
  it.each(Object.keys(locales))("%s has every English key and no other, with the same placeholders and no em dash", (locale) => {
    const messages = locales[locale] ?? {};
    expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
    for (const [key, english] of Object.entries(en as Record<string, Message>)) {
      const message = messages[key];
      if (!message) continue;
      expect({ key, slots: slots(message) }).toEqual({ key, slots: slots(english) });
      expect(message.message, key).not.toContain(String.fromCharCode(0x2014));
      expect(message.message.trim(), key).not.toBe("");
    }
  });

  it("defines every message the manifest and the popup use", () => {
    // The script's t(...) calls, ternaries included: every quoted word inside them is a key.
    const scriptKeys = [...popupScript.matchAll(/\bt\(([^)]*)\)/g)].flatMap((call) => [...(call[1] ?? "").matchAll(/"(\w+)"/g)]);
    const used = [
      ...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g),
      ...popupHtml.matchAll(/data-i18n(?:-\w+)?="(\w+)"/g),
      ...scriptKeys,
    ].map((match) => match[1] ?? "");
    expect(scriptKeys.length).toBeGreaterThan(10);
    for (const key of [...used, "statusConnected", "statusOffline", "handedOver", "inClaudeGroup", "inUse", "notWeb", "pausedNote", "tabsInGroup", "yourTabsInUse"]) {
      expect(en, key).toHaveProperty(key);
    }
  });

  it("gives the count placeholder in every language", () => {
    for (const messages of Object.values(locales)) {
      expect(messages.yourTabsInUse?.message).toContain("$COUNT$");
      expect(messages.yourTabsInUse?.placeholders?.count?.content).toBe("$1");
    }
  });
});
