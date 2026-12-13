import assert from "node:assert/strict";
import {
  b64urlEncode, createTicket, derivePairing, exportPublicKey, generateKeyPair,
  open, openWithTicket, seal, sealWelcome, ticketToUrl,
} from "../../../packages/protocol/dist/index.js";

// Use the production phone client all the way from pairing to the decrypted prompt.
// Only the other end of the loopback connection is scripted. Its keys live for one context.
async function conversation(browser, origin, viewport) {
  const context = await browser.newContext({ viewport, locale: "en-US" });
  const errors = [];
  try {
    const machine = await generateKeyPair({ extractable: true });
    const machinePublicKey = await exportPublicKey(machine.publicKey);
    const room = "demo-room";
    const deviceId = "test-device";
    const deviceToken = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
    const ticket = await createTicket({ relay: origin, room, machinePublicKey });
    let key;
    await context.route(`**/tickets/${ticket.ticketId}/hello`, async route => {
      const hello = await openWithTicket(ticket, route.request().postDataJSON().sealed);
      ({ key } = await derivePairing({
        ownPrivateKey: machine.privateKey, ownPublicKey: machinePublicKey, peerPublicKey: hello.devicePublicKey,
        role: "computer", ticketId: ticket.ticketId, ticketSecret: ticket.secret,
      }));
      await route.fulfill({ json: {} });
    });
    await context.route(`**/tickets/${ticket.ticketId}/reply?*`, async route => {
      const welcome = { v: 1, kind: "welcome", computer: "Demo computer", deviceId, deviceToken };
      await route.fulfill({ json: { sealed: await sealWelcome(key, ticket.ticketId, welcome) } });
    });
    await context.addInitScript(() => localStorage.setItem("afar:direct", "off"));

    const session = { sessionId: "notes", title: "Draft release notes", folder: "~/projects/notes", surface: "cli", status: "idle" };
    const prompt = "Summarize the release.";
    let mode = "plan";
    let missNextSettings = false;
    let missedSettings = 0;
    const received = [];
    let currentSocket;
    let ready = Promise.resolve();
    let sequence = 0;
    let queue = Promise.resolve();
    await context.routeWebSocket(`**/rooms/${room}/ws`, socket => {
      const send = async payload => {
        const seq = ++sequence;
        const envelope = await seal({ key, room, from: "computer", to: deviceId, seq, payload: { v: 1, ...payload } });
        socket.send(JSON.stringify({ rseq: seq, envelope }));
        return envelope;
      };
      const accept = async raw => {
        const frame = JSON.parse(raw);
        if (frame.t === "auth") {
          assert.equal(frame.id, deviceId);
          assert.equal(frame.token, deviceToken);
          currentSocket = socket;
          await ready;
          socket.send(JSON.stringify({ t: "ready" }));
          return;
        }
        if (frame.t === "ack") return;
        for (const envelope of Array.isArray(frame) ? frame : [frame]) {
          const message = await open({ key, envelope, expectedFrom: deviceId, self: "computer" });
          socket.send(JSON.stringify({ t: "stored", seq: envelope.seq }));
          if (message.type === "ping") await send({ type: "session.list", sessions: [session] });
          if (message.type === "config.get") {
            if (missNextSettings) {
              missNextSettings = false;
              missedSettings++;
            } else await send({ type: "config.state", sessionId: session.sessionId, rows: [
              { key: "permissionMode", label: "Permission mode", kind: "choice", value: mode, options: [mode] },
            ] });
          }
          if (message.type !== "prompt.send") continue;
          received.push(message);
          const scoped = { sessionId: session.sessionId };
          await send({ ...scoped, type: "turn.start", turnId: "release", from: "phone", text: message.text, promptId: message.promptId });
          await send({ ...scoped, type: "turn.delta", rowId: "release-answer", text: "Release " });
          const last = await send({ ...scoped, type: "turn.delta", rowId: "release-answer", text: "is ready." });
          // A relay may deliver an envelope again before its cursor is saved.
          socket.send(JSON.stringify({ rseq: ++sequence, envelope: last }));
          await send({ ...scoped, type: "turn.delta", rowId: "release-answer", text: " Draft saved." });
          await send({ type: "session.update", session: { ...session, title: "Release notes complete" } });
        }
      };
      socket.onMessage(raw => { queue = queue.then(() => accept(raw)).catch(error => errors.push(error)); });
    });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error));
    await page.goto(`${ticketToUrl(origin, ticket)}&mk=${machinePublicKey}&cn=Demo`);
    await page.getByRole("heading", { name: /connected to demo computer/i }).waitFor();
    // Reopening the app with its stored pairing is how a person returns later.
    await page.goto(origin);
    await page.getByText(session.title, { exact: true }).first().click();
    const composer = page.getByRole("textbox", { name: "Message Claude" });
    await composer.fill(prompt);
    const reconnect = Promise.withResolvers();
    ready = reconnect.promise;
    await currentSocket.close({ code: 1001, reason: "Restarting test relay" });
    try {
      await page.locator(".thread .conn.reconnecting").first().waitFor({ state: "attached" });
      assert.equal(await composer.inputValue(), prompt, "a link interruption preserves the draft");
    } finally {
      reconnect.resolve();
    }
    await page.locator(".thread .conn.reconnecting").first().waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    // The final words follow the repeated envelope. Wait for the streaming text to finish painting.
    await page.locator(".thread-title").getByText("Release notes complete", { exact: true }).waitFor();
    const reply = page.locator('[data-row="release-answer"]');
    await reply.getByText("Release is ready. Draft saved.", { exact: true }).waitFor();
    await queue;
    assert.equal(received.length, 1, "the computer received one prompt");
    assert.equal(received[0].sessionId, session.sessionId);
    assert.equal(received[0].text, prompt);
    assert.ok(received[0].promptId, "the remote assigned a prompt id");
    assert.equal(await page.locator(".row-user .bubble").filter({ hasText: prompt }).count(), 1);
    assert.equal(await reply.innerText(), "Release is ready. Draft saved.");
    if (viewport.width === 390) {
      await page.locator(".pill").getByText("Plan", { exact: true }).waitFor();
      await page.waitForFunction(({ room, sessionId }) => new Promise(resolve => {
        const request = indexedDB.open("afar");
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction("cache").objectStore("cache").get(room);
          read.onsuccess = () => {
            db.close();
            resolve(read.result?.controls?.settings?.[sessionId]?.rows.some(row => row.key === "permissionMode" && row.value === "plan"));
          };
        };
      }), { room, sessionId: session.sessionId }, { polling: 150, timeout: 8000 });
      mode = "auto";
      missNextSettings = true;
      await page.reload();
      // The computer changed mode while this phone was away. Its first reply on reconnect is lost.
      await page.locator(".pill").getByText("Auto", { exact: true }).waitFor({ timeout: 15_000 });
      assert.equal(missedSettings, 1);
    }
    // A sleeping computer reads its mailbox after the browser has erased its pairing.
    // Deleting the relay member here would also erase all its undelivered mail.
    const mailbox = [];
    let reachable = viewport.width === 390;
    await context.route(`**/rooms/${room}/send`, async route => {
      if (!reachable) return route.abort();
      assert.equal(route.request().headers().authorization, `Bearer ${deviceToken}`);
      const envelope = route.request().postDataJSON();
      mailbox.push(envelope);
      await route.fulfill({ json: { t: "stored", from: deviceId, seq: envelope.seq, rseq: 1 } });
    });
    await context.route(`**/rooms/${room}/devices/${deviceId}`, route => {
      mailbox.length = 0;
      return route.fulfill({ json: { ok: true } });
    });
    await page.goto(origin + "/settings");
    await page.getByRole("button", { name: "Unpair this device" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Unpair", exact: true }).click();
    await page.locator(".welcome").waitFor();
    const pairingsLeft = await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("afar");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const count = db.transaction("computers").objectStore("computers").count();
        count.onsuccess = () => { db.close(); resolve(count.result); };
        count.onerror = () => { db.close(); reject(count.error); };
      };
    }));
    assert.equal(pairingsLeft, 0, "the browser erased the pairing and its keys before reconnecting");
    if (!reachable) {
      await page.getByText(/could not reach the computer/i).waitFor({ timeout: 3000 });
      reachable = true;
      await page.evaluate(() => dispatchEvent(new Event("online")));
    }
    await page.getByText(/the relay has the removal request/i).waitFor({ timeout: 5000 });
    assert.equal(mailbox.length, 1, "the relay kept the self-revocation for the computer");
    assert.deepEqual(await open({ key, envelope: mailbox[0], expectedFrom: deviceId, self: "computer" }),
      { v: 1, type: "device.revoke", deviceId });
    await page.reload();
    await page.locator(".welcome").waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

export async function run({ browser, origin }) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await conversation(browser, origin, viewport);
  }
}
