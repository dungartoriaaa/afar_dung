import assert from "node:assert/strict";
import { onSurfaces, pickFolder } from "./pages.mjs";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGOQivgvFfGfAUIBACTWBcWbCXMJAAAAAElFTkSuQmCC", "base64");
const prompt = "Review the attached inventory.";
const folder = "inventory-review";

async function browseErrors(sheet) {
  await sheet.getByRole("button", { name: /Choose a folder on/ }).click();
  await sheet.getByRole("button", { name: /^dev/ }).click();
  const up = sheet.getByRole("button", { name: "Up one level" });
  await up.click();
  await sheet.locator(".np-path b").getByText("/home", { exact: true }).waitFor();
  await up.click();
  await sheet.getByText(/A session can't start here/).waitFor();
  assert.equal(await sheet.getByRole("button", { name: "Use this folder" }).count(), 0);
  await sheet.getByRole("button", { name: "srv", exact: true }).click();
  await sheet.getByText(/can't open this folder/).waitFor();
  assert.equal(await sheet.getByRole("button", { name: "Use this folder" }).count(), 0);
  await sheet.getByRole("button", { name: "Back to projects" }).click();
}

async function chooseNewFolder(sheet) {
  await sheet.getByRole("button", { name: "New folder" }).click();
  const name = sheet.getByRole("textbox", { name: "Folder name" });
  const use = sheet.getByRole("button", { name: "Use this folder" });
  assert.ok(await use.isDisabled(), "An empty name cannot be used");
  for (const [value, reason] of [["..", /can't be named/], ["one/two", /can't contain/], ["a".repeat(81), /80 characters/]]) {
    await name.fill(value);
    assert.match(await sheet.getByRole("alert").innerText(), reason);
    assert.ok(await use.isDisabled());
  }
  await name.fill(folder);
  assert.equal(await sheet.getByRole("alert").count(), 0);
  await use.click();
}

async function addViaMenu(page, item, payload) {
  await page.getByRole("button", { name: "Photos, files and folder" }).click();
  for (const name of [/Add photo/, /Add file/, /Choose a folder/]) {
    assert.ok(await page.getByRole("menuitem", { name }).isVisible());
  }
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("menuitem", { name: item }).click(),
  ]);
  await chooser.setFiles(payload);
}

async function addTransfer(target, how) {
  await target.evaluate((el, { encoded, how }) => {
    const data = new DataTransfer();
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    data.items.add(new File([bytes], how + ".png", { type: "image/png" }));
    if (how === "drop") data.items.add(new File(["a,b\n1,2\n"], "inventory.csv", { type: "text/csv" }));
    // Synthetic clipboard and drag events on WebKit do not take a populated DataTransfer in every constructor.
    for (const type of how === "paste" ? ["paste"] : ["dragover", "drop"]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, how === "paste" ? "clipboardData" : "dataTransfer", { value: data });
      el.dispatchEvent(event);
    }
  }, { encoded: png.toString("base64"), how });
}

export async function run(options) {
  await onSurfaces(options, async (page, phone) => {
    await page.goto(options.origin + "/?demo");
    const screen = page.locator(phone ? ".screen.home" : ".desk-start");
    const field = screen.locator(".start-field textarea");
    const sheet = await pickFolder(page);
    await browseErrors(sheet);
    await chooseNewFolder(sheet);
    await screen.getByText(folder, { exact: true }).waitFor();
    await addViaMenu(page, /Add photo/, { name: "unreadable.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
    await screen.getByText("That photo couldn't be read.").waitFor();
    await addViaMenu(page, /Add photo/, { name: "inventory.png", mimeType: "image/png", buffer: png });
    const photos = screen.locator(".start-trays .photo-thumb img");
    await photos.first().waitFor();
    await addTransfer(field, "paste");
    await photos.nth(1).waitFor();
    await addTransfer(screen, "drop");
    await photos.nth(2).waitFor();
    const files = screen.locator(".start-trays .file-draft");
    await files.getByText("inventory.csv").waitFor();
    await addViaMenu(page, /Add file/, { name: "extra.txt", mimeType: "text/plain", buffer: Buffer.from("extra draft") });
    await files.filter({ hasText: "extra.txt" }).getByRole("button").click();
    assert.equal(await files.count(), 1);
    await screen.getByRole("button", { name: "Remove photo" }).nth(1).click();
    assert.equal(await photos.count(), 2);
    await field.fill("/review");
    await screen.locator(".start-send").click();
    await page.getByRole("alert").filter({ hasText: "A session can't start with a slash command" }).waitFor({ timeout: 6000 });
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    const restored = page.locator(".newthread .start-field textarea");
    assert.equal(await restored.inputValue(), "/review");
    assert.equal(await page.locator(".newthread .photo-thumb img").count(), 2);
    assert.match(await page.locator(".newthread .file-draft").innerText(), /inventory\.csv/);
    await restored.fill(prompt);
    if (phone) await page.locator(".newthread .start-send").click();
    else await restored.press("Enter");
    await page.locator(".nt-bubble").getByText(prompt, { exact: true }).waitFor();
    assert.equal(await page.locator(".nt-photos img").count(), 2);
    assert.deepEqual(await page.locator(".nt-files li").allTextContents(), ["inventory.csv"]);
    await page.waitForURL(/\/s\/s-new-/);
    const thread = page.locator(".thread-inner");
    await thread.getByText(prompt, { exact: true }).first().waitFor();
    assert.equal(await thread.locator(".sent-photo img").count(), 2);
    assert.equal(await thread.locator(".file-chip").count(), 1);
    assert.match(await thread.locator(".file-chip").innerText(), /inventory\.csv/);
    await page.locator(".thread-title").getByText(folder, { exact: false }).waitFor();
  });
}
