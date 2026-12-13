import { describe, expect, it } from "vitest";

import { readPlatform } from "../app/platform";
import { creationOptions, failureLine, lockFailure, lockSupport, passkeyName, requestOptions } from "./passkey";

const IPHONE = readPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1");
const ANDROID = readPlatform("Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36");
const ZALO = readPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/526");
const COMPUTER = readPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");

const domError = (name: string, message = "") => Object.assign(new Error(message), { name });

describe("creationOptions", () => {
  const options = creationOptions({ challenge: new Uint8Array(32), userId: new Uint8Array(16), computer: "DEV-LAPTOP" });

  it("asks for a discoverable credential, which every passkey app can store", () => {
    expect(options.authenticatorSelection).toEqual({
      authenticatorAttachment: "platform",
      residentKey: "required",
      requireResidentKey: true,
      userVerification: "required",
    });
  });

  it("asks for no attestation and no extensions, with the common algorithms", () => {
    expect(options.attestation).toBe("none");
    expect(options.extensions).toBeUndefined();
    expect(options.pubKeyCredParams.map(p => p.alg)).toEqual([-7, -8, -257]);
  });

  it("stays on this origin and names the entry after the computer", () => {
    expect(options.rp).toEqual({ name: "Afar" });
    expect(options.user.name).toBe("Afar lock · DEV-LAPTOP");
    expect(options.user.displayName).toBe("Afar lock · DEV-LAPTOP");
    expect(passkeyName("  ")).toBe("Afar lock");
  });
});

describe("requestOptions", () => {
  it("allows only the saved credential, verified", () => {
    const id = new Uint8Array([1, 2, 3]);
    const options = requestOptions(id, new Uint8Array(32));
    expect(options.allowCredentials).toEqual([{ type: "public-key", id }]);
    expect(options.userVerification).toBe("required");
  });
});

describe("lockFailure", () => {
  it("reads a cancel from Chrome's and Safari's words", () => {
    expect(lockFailure(domError("NotAllowedError", "The operation either timed out or was not allowed. See: https://www.w3.org/TR/webauthn-2/#sctn-privacy-considerations-client."))).toBe("cancelled");
    expect(lockFailure(domError("NotAllowedError", "This request has been cancelled by the user."))).toBe("cancelled");
    expect(lockFailure(domError("NotAllowedError"))).toBe("cancelled");
    expect(lockFailure(domError("AbortError"))).toBe("cancelled");
  });

  it("reads a passkey app's own failure as the provider's", () => {
    expect(lockFailure(domError("NotAllowedError", "The operation couldn't be completed. (com.apple.AuthenticationServices.AuthorizationError error 1004.)"))).toBe("provider");
    expect(lockFailure(domError("NotAllowedError", "Operation failed."))).toBe("provider");
    expect(lockFailure(domError("ConstraintError"))).toBe("provider");
    expect(lockFailure(domError("UnknownError"))).toBe("provider");
  });

  it("names a passkey already saved, a wrong origin and no support", () => {
    expect(lockFailure(domError("InvalidStateError"))).toBe("exists");
    expect(lockFailure(domError("SecurityError"))).toBe("origin");
    expect(lockFailure(domError("NotSupportedError"))).toBe("unsupported");
    expect(lockFailure(new TypeError("x"))).toBe("failed");
    expect(lockFailure(undefined)).toBe("failed");
  });
});

describe("lockSupport", () => {
  const base = { platform: IPHONE, hasWebAuthn: true, hasPlatformAuthenticator: true, isSecureContext: true, hostname: "app.example.com" };

  it("lets a phone with a screen lock on https try", () => {
    expect(lockSupport(base)).toBeUndefined();
    expect(lockSupport({ ...base, hostname: "localhost" })).toBeUndefined();
  });

  it("stops before asking on an IP address or plain http", () => {
    expect(lockSupport({ ...base, hostname: "192.168.1.20" })).toBe("origin");
    expect(lockSupport({ ...base, hostname: "[::1]" })).toBe("origin");
    expect(lockSupport({ ...base, isSecureContext: false })).toBe("origin");
  });

  it("tells an app's browser from a phone without a screen lock", () => {
    expect(lockSupport({ ...base, platform: ZALO, hasPlatformAuthenticator: false })).toBe("inApp");
    expect(lockSupport({ ...base, platform: ZALO, hasWebAuthn: false })).toBe("inApp");
    expect(lockSupport({ ...base, hasPlatformAuthenticator: false })).toBe("noPlatform");
    expect(lockSupport({ ...base, hasWebAuthn: false })).toBe("unsupported");
  });
});

describe("failureLine", () => {
  it("words a passkey app's failure for each platform", () => {
    expect(failureLine("provider", IPHONE)).toBe("lock.fail.providerIos");
    expect(failureLine("provider", ANDROID)).toBe("lock.fail.providerAndroid");
    expect(failureLine("provider", COMPUTER)).toBe("lock.fail.provider");
  });

  it("names the app whose browser has no passkeys, where it can", () => {
    expect(failureLine("inApp", ZALO)).toBe("lock.fail.inApp");
    expect(failureLine("inApp", readPlatform("Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0 Mobile Safari/537.36"))).toBe("lock.fail.inAppGeneric");
  });

  it("points an iPhone's cancel at the passkey app too", () => {
    expect(failureLine("cancelled", IPHONE)).toBe("lock.fail.cancelledIos");
    expect(failureLine("cancelled", ANDROID)).toBe("lock.fail.cancelled");
  });
});
