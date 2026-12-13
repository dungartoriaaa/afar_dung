import assert from "node:assert/strict";
import { action, box, phone, sent, withPage } from "./pages.mjs";

// Voice typing in the message box, against the demo computer: the microphone is made here (a tone that comes and goes
// like speech, or silence, or a refusal), everything after it is the app's own recording, decoding and sending.

const thread = "/s/s-notes?demo";
const mic = page => action(page, "Voice typing");
const line = page => page.locator(".voice-line");
/** What the demo computer makes of any recording (src/remote/demo-voice.ts). */
const WORDS = "Run the tests again and tell me what still fails.";

/** Stands in for the device's microphone: `speech`, `silence` or `blocked`. Every stream it gave is kept to look at. */
async function microphone(page, kind) {
  await page.evaluate(kind => {
    window.__streams = [];
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (kind === "blocked") throw new DOMException("Permission denied", "NotAllowedError");
      if (!constraints.audio || constraints.video) throw new Error("only the microphone is asked for");
      const context = new AudioContext();
      const out = context.createMediaStreamDestination();
      const gain = context.createGain();
      gain.gain.value = 0;
      if (kind === "speech") for (let i = 0; i < 60; i++) gain.gain.setValueAtTime(i % 4 === 3 ? 0 : 0.3, context.currentTime + i * 0.15);
      const tone = context.createOscillator();
      tone.connect(gain).connect(out);
      tone.start();
      window.__streams.push(out.stream);
      return out.stream;
    };
  }, kind);
}
const isMicrophoneOff = page => page.evaluate(() => window.__streams.every(s => s.getTracks().every(t => t.readyState === "ended")));

async function say(page) {
  await mic(page).click();
  await page.getByRole("group", { name: "Recording" }).waitFor();
  await page.waitForTimeout(1500);
}

async function typed(page) {
  const input = box(page);
  await input.fill("Please  once more.");
  await input.evaluate(el => el.setSelectionRange(7, 7));
  await say(page);
  assert.equal(await input.isVisible(), false, "the recording takes the box's place");
  assert.notEqual(await page.getByRole("timer").textContent(), "0:00");
  assert.ok(await action(page, "Done, turn it into text").evaluate(el => el === document.activeElement), "a key ends what a key began");
  await action(page, "Done, turn it into text").click();
  await line(page).getByText("Turning into text").waitFor();
  assert.ok(await isMicrophoneOff(page), "the microphone is let go as the recording ends");
  await page.waitForFunction(words => document.querySelector(".composer textarea").value.includes(words), WORDS);
  assert.equal(await input.inputValue(), `Please ${WORDS} once more.`);
  assert.equal(await line(page).count(), 0);
  assert.equal(await sent(page).filter({ hasText: WORDS }).count(), 0, "nothing is sent on its own");
}

/** Whatever goes wrong, the draft stays and one line says what happened. */
async function keepsDraft(page) {
  const input = box(page);
  await input.fill("My draft");
  await microphone(page, "speech");
  await say(page);
  await action(page, "Drop this recording").click();
  await input.waitFor();
  assert.equal(await input.inputValue(), "My draft");
  assert.equal(await line(page).count(), 0);
  assert.ok(await isMicrophoneOff(page));

  await microphone(page, "blocked");
  await mic(page).click();
  await line(page).getByText("The microphone is blocked.", { exact: false }).waitFor();
  await microphone(page, "silence");
  await say(page);
  await action(page, "Done, turn it into text").click();
  await line(page).getByText("Nothing was heard.").waitFor();
  assert.equal(await input.inputValue(), "My draft");
  await input.fill("My draft, typed on");
  await line(page).waitFor({ state: "detached" });
}

async function leaves(page) {
  await microphone(page, "speech");
  await say(page);
  // Out of sight (the phone locked, another app): the recording ends there and still becomes text.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await line(page).getByText("Turning into text").waitFor();
  assert.ok(await isMicrophoneOff(page));
  await page.waitForFunction(words => document.querySelector(".composer textarea").value === words, WORDS);
  await page.evaluate(() => delete document.visibilityState);
  // Another screen: the recording is dropped.
  await say(page);
  await page.evaluate(() => history.back());
  await page.locator(".composer").waitFor({ state: "detached" });
  assert.ok(await isMicrophoneOff(page));
}

async function turnsOn(page) {
  await mic(page).click();
  const sheet = page.getByRole("dialog", { name: "Voice typing" });
  await sheet.getByText("downloads 911 MB once", { exact: false }).waitFor();
  await sheet.getByRole("button", { name: "Turn on" }).click();
  await sheet.getByText("Downloading, 73 of 911 MB").waitFor();
  await sheet.getByText("Downloading, 519 of 911 MB").waitFor();
  await sheet.getByText("Unpacking", { exact: false }).waitFor();
  await sheet.getByRole("button", { name: "Got it" }).click();
  await sheet.waitFor({ state: "detached" });
  await microphone(page, "speech");
  await typed(page);
}

export async function run({ browser, origin, engine }) {
  // Playwright's WebKit on Windows has no recorder: there the box shows no microphone at all.
  let canRecord = true;
  await withPage(browser, origin, phone, thread, async page => {
    await box(page).waitFor();
    canRecord = await page.evaluate(() => Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined");
    assert.equal(await mic(page).count(), canRecord ? 1 : 0);
    const { width, height } = canRecord ? await mic(page).evaluate(el => {
      const reach = getComputedStyle(el, "::after");
      return { width: parseFloat(reach.width), height: parseFloat(reach.height) };
    }) : { width: 44, height: 44 };
    assert.ok(width >= 44 && height >= 44, `the microphone takes a finger: ${width} x ${height}`);
  });
  if (!canRecord) return console.log(`${engine} cannot record here: the rest of voice typing is checked on the other engine`);

  await withPage(browser, origin, phone, thread + "&voice=off", turnsOn);
  await withPage(browser, origin, phone, thread, keepsDraft);
  await withPage(browser, origin, phone, "/?demo", async page => {
    await page.getByText("Release notes", { exact: false }).first().click();
    await box(page).waitFor();
    await leaves(page);
  });
  await withPage(browser, origin, phone, thread + "&voice=no-space", async page => {
    await mic(page).click();
    await action(page, "Turn on").click();
    await page.getByRole("alert").getByText("2.3 GB of free space", { exact: false }).waitFor();
    await action(page, "Retry").waitFor();
  });
  await withPage(browser, origin, phone, thread + "&voice=busy", async page => {
    await microphone(page, "speech");
    await say(page);
    await action(page, "Done, turn it into text").click();
    await line(page).getByText("busy with another recording", { exact: false }).waitFor();
    // The recording is kept for another try, through what is typed meanwhile.
    await box(page).fill("My draft");
    await line(page).getByRole("button", { name: "Retry" }).click();
    await line(page).getByText("Turning into text").waitFor();
  });
}
