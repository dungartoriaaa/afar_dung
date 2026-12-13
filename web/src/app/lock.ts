import { createSignal } from "solid-js";
import { b64urlDecode, b64urlEncode } from "@afar/protocol";

import { CACHE, run } from "../remote/db";
import { isUserVerified, LOCKED, LockClock } from "../model/lock";
import { creationOptions, lockFailure, lockSupport, requestOptions, type LockFailure } from "../model/passkey";
import { PIN_ITERATIONS, PinTries, checkPin, hashPin, type PinRecord } from "../model/pin";
import { platform } from "./platform";

// The app lock: once turned on, opening Afar after 5 minutes away asks for the
// phone's own Face ID, fingerprint or passcode (WebAuthn user verification on
// a passkey made for this), or for a 6-digit app PIN where no passkey can be
// made. Nothing leaves the phone; there is no server to check a signature, so
// either way this guards the screen, not the keys.

/** The passkey the lock asks for; present means the lock is on with the phone's screen lock. */
const CREDENTIAL = "afar.lock";
/** Set while the lock is on with an app PIN; its hash is in IndexedDB. */
const PIN_ON = "afar.lock.pin";
/** The passkey's user handle, kept so turning the lock on again replaces the passkey instead of adding one. */
const USER = "afar.lock.user";
const PIN_RECORD = "afar:lock:pin";
/** While in view and unlocked, "still here" this often, so a reload in use does not lock. */
const HEARTBEAT_MS = 15_000;

export type LockMethod = "passkey" | "pin";
export type UnlockResult = "unlocked" | "cancelled" | "failed";
export type PinUnlock =
  | { result: "unlocked" }
  | { result: "wrong"; waitMs: number }
  | { result: "wait"; waitMs: number }
  | { result: "failed" }; // the stored hash could not be read

const clock = new LockClock(localStorage);
const tries = new PinTries(localStorage);
const savedMethod = (): LockMethod | undefined =>
  localStorage.getItem(CREDENTIAL) ? "passkey" : localStorage.getItem(PIN_ON) === "1" ? "pin" : undefined;

const [method, setMethod] = createSignal(savedMethod());
const isOn = () => method() !== undefined;
const [isLocked, setLocked] = createSignal(isOn() && clock.check(Date.now()));

export { isLocked, isOn as isLockOn, method as lockMethod };

/** Watches the app leave and come back; call once at start. */
export function watchLock(): void {
  // Time away inside this page, which a wall clock set back cannot shorten.
  let hiddenAt = performance.now();
  let lastBeat = performance.now();
  /** In view: lock if the page was away too long (hidden, frozen or asleep), else still here. */
  const inView = (awayInPage: number) => {
    lastBeat = performance.now();
    if (!isOn() || isLocked() || document.visibilityState !== "visible") return;
    if (clock.check(Date.now(), awayInPage)) setLocked(true);
    else clock.stillHere(Date.now());
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") return inView(performance.now() - hiddenAt);
    if (isOn() && !isLocked()) clock.stillHere(Date.now());
    hiddenAt = performance.now();
  });
  // Restored from the back/forward cache: no load and no visibility change ran.
  addEventListener("pageshow", event => {
    if (event.persisted) inView(performance.now() - hiddenAt);
  });
  setInterval(() => inView(performance.now() - lastBeat), HEARTBEAT_MS);
  // Another tab turned the lock on or off, or locked.
  addEventListener("storage", event => {
    if (event.key !== CREDENTIAL && event.key !== PIN_ON && event.key !== LOCKED) return;
    setMethod(savedMethod());
    if (!isOn()) setLocked(false);
    else if (localStorage.getItem(LOCKED) === "1") setLocked(true);
  });
  inView(0);
}

/** Why the phone's screen lock cannot be used here, checked before asking; undefined when it can. */
export async function passkeyProblem(): Promise<LockFailure | undefined> {
  const hasWebAuthn = typeof PublicKeyCredential !== "undefined" && Boolean(navigator.credentials);
  let hasPlatformAuthenticator = false;
  try {
    hasPlatformAuthenticator = hasWebAuthn && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    // Refused to answer: as good as none.
  }
  return lockSupport({ platform, hasWebAuthn, hasPlatformAuthenticator, isSecureContext, hostname: location.hostname });
}

/** Whether this phone has a screen lock the app can ask for. */
export const canLock = async () => (await passkeyProblem()) === undefined;

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

function userHandle(): Uint8Array {
  const saved = localStorage.getItem(USER);
  if (saved) return b64urlDecode(saved);
  const made = random(16);
  localStorage.setItem(USER, b64urlEncode(made));
  return made;
}

function turnedOn(next: LockMethod): void {
  clock.unlocked(Date.now());
  tries.passed();
  setMethod(next);
}

/**
 * Turns the lock on with the phone's screen lock: the phone asks for it once
 * to make the passkey, named after `computer` in the passkey app. Refused
 * while locked, as turning it off is: it would replace the lock that guards the screen.
 */
export async function turnLockOn(computer: string): Promise<{ ok: true } | { ok: false; failure: LockFailure }> {
  if (isLocked()) return { ok: false, failure: "failed" };
  const problem = await passkeyProblem();
  if (problem) return { ok: false, failure: problem };
  try {
    const created = (await navigator.credentials.create({
      publicKey: creationOptions({ challenge: random(32), userId: userHandle(), computer }),
    })) as PublicKeyCredential | null;
    if (!created) return { ok: false, failure: "failed" };
    localStorage.setItem(CREDENTIAL, b64urlEncode(new Uint8Array(created.rawId)));
    localStorage.removeItem(PIN_ON);
    await forgetPin();
    turnedOn("passkey");
    return { ok: true };
  } catch (error) {
    return { ok: false, failure: lockFailure(error) };
  }
}

const loadPin = () => run<PinRecord | undefined>(CACHE, "readonly", store => store.get(PIN_RECORD));
const forgetPin = () => run(CACHE, "readwrite", store => store.delete(PIN_RECORD)).then(() => undefined, () => undefined);

/** Turns the lock on with a 6-digit app PIN, or changes it; false when it could not be kept, and while locked. */
export async function turnPinOn(pin: string, iterations = PIN_ITERATIONS): Promise<boolean> {
  if (isLocked()) return false;
  try {
    const record = await hashPin(pin, iterations);
    await run(CACHE, "readwrite", store => store.put(record, PIN_RECORD));
    localStorage.setItem(PIN_ON, "1");
    localStorage.removeItem(CREDENTIAL);
    turnedOn("pin");
    return true;
  } catch {
    return false;
  }
}

/** Turns the lock off from Settings; refused while locked (Settings in another mode can be reached). */
export function turnLockOff(): void {
  if (isLocked()) return;
  clearLock();
}

function clearLock(): void {
  localStorage.removeItem(CREDENTIAL);
  localStorage.removeItem(PIN_ON);
  void forgetPin();
  clock.clear();
  tries.passed();
  setMethod(undefined);
  setLocked(false);
}

function unlocked(): void {
  clock.unlocked(Date.now());
  tries.passed();
  setLocked(false);
}

/** Asks for the phone's screen lock; the app opens only on a verified answer. */
export async function unlock(): Promise<UnlockResult> {
  const id = localStorage.getItem(CREDENTIAL);
  if (!id) {
    clearLock();
    return "unlocked";
  }
  try {
    const assertion = (await navigator.credentials.get({ publicKey: requestOptions(b64urlDecode(id), random(32)) })) as PublicKeyCredential | null;
    const response = assertion?.response as AuthenticatorAssertionResponse | undefined;
    if (!response || !isUserVerified(new Uint8Array(response.authenticatorData))) return "failed";
    unlocked();
    return "unlocked";
  } catch (error) {
    return lockFailure(error) === "cancelled" ? "cancelled" : "failed";
  }
}

/** How long until the next PIN try is allowed. */
export const pinWaitMs = () => tries.waitMs(Date.now());

/** Checks a PIN; a wrong one counts towards the next wait. */
export async function unlockWithPin(pin: string): Promise<PinUnlock> {
  const wait = tries.waitMs(Date.now());
  if (wait > 0) return { result: "wait", waitMs: wait };
  let record: PinRecord | undefined;
  try {
    record = await loadPin();
  } catch {
    return { result: "failed" };
  }
  // The PIN's record is gone with the storage the lock was kept in: nothing to guard.
  if (!record) {
    clearLock();
    return { result: "unlocked" };
  }
  if (await checkPin(pin, record)) {
    unlocked();
    return { result: "unlocked" };
  }
  tries.missed(Date.now());
  return { result: "wrong", waitMs: tries.waitMs(Date.now()) };
}

/** Every pairing is gone: the lock goes with them. */
export const forgetLock = clearLock;
