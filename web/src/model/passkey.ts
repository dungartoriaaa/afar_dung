// The app lock's passkey: what the phone is asked to make and to check, and
// what each refusal means. Pure, so the options and the error mapping are
// tested alone (app/lock.ts does the asking).
import type { MessageKey } from "../i18n/en";
import type { Platform } from "../app/platform";

/** Why a passkey could not be made, each with its own line and fix. */
export type LockFailure =
  | "cancelled" // the person closed the sheet, or it timed out
  | "provider" // the passkey app (Microsoft Authenticator, a password manager) refused or failed
  | "noPlatform" // no Face ID, fingerprint or passcode here
  | "exists" // InvalidStateError: one already saved for this account
  | "origin" // SecurityError: an address that cannot hold a passkey
  | "unsupported" // no WebAuthn here, or none of the algorithms
  | "inApp" // an app's built-in browser, which has no passkeys
  | "failed"; // anything else

/** ES256 first (every authenticator has it), then Ed25519 and RS256 (Windows Hello). */
const ALGORITHMS = [-7, -8, -257];

/** "Afar lock · DEV-LAPTOP": what the passkey app lists, so the entry is recognisable there. */
export function passkeyName(computer: string): string {
  const name = computer.trim();
  return name ? `Afar lock · ${name}` : "Afar lock";
}

/**
 * The credential to make. Discoverable, because third-party passkey apps
 * (1Password, Bitwarden, Samsung Pass, Google Password Manager) store only
 * those, and a non-discoverable one is refused there. No rp.id: the passkey
 * belongs to this origin alone. No extensions: some providers refuse unknown ones.
 */
export function creationOptions(input: { challenge: Uint8Array; userId: Uint8Array; computer: string }): PublicKeyCredentialCreationOptions {
  const name = passkeyName(input.computer);
  return {
    challenge: input.challenge as Uint8Array<ArrayBuffer>,
    rp: { name: "Afar" },
    user: { id: input.userId as Uint8Array<ArrayBuffer>, name, displayName: name },
    pubKeyCredParams: ALGORITHMS.map(alg => ({ type: "public-key", alg })),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "required",
      requireResidentKey: true,
      userVerification: "required",
    },
    attestation: "none",
    // Long enough to pick another passkey app when iOS offers one.
    timeout: 120_000,
  };
}

/** The unlock: only the saved credential, and only with Face ID, fingerprint or passcode. */
export function requestOptions(id: Uint8Array, challenge: Uint8Array): PublicKeyCredentialRequestOptions {
  return {
    challenge: challenge as Uint8Array<ArrayBuffer>,
    allowCredentials: [{ type: "public-key", id: id as Uint8Array<ArrayBuffer> }],
    userVerification: "required",
    timeout: 60_000,
  };
}

/**
 * What a refusal from navigator.credentials.create means. Chrome words every
 * NotAllowedError the same ("timed out or was not allowed"), so that one reads
 * as cancelled; Safari says "cancelled" for a cancel and passes the passkey
 * app's own error (AuthorizationError 1004, "failed") otherwise.
 */
export function lockFailure(error: unknown): LockFailure {
  const name = (error as { name?: unknown } | null)?.name;
  const message = String((error as { message?: unknown } | null)?.message ?? "");
  switch (name) {
    case "NotAllowedError":
      return !message || /cancel|timed out|not allowed|error 1001\b/i.test(message) ? "cancelled" : "provider";
    case "AbortError":
      return "cancelled";
    case "InvalidStateError":
      return "exists";
    case "SecurityError":
      return "origin";
    case "NotSupportedError":
      return "unsupported";
    case "ConstraintError":
    case "UnknownError":
      return "provider";
    default:
      return "failed";
  }
}

/** Whether a passkey can be asked for here at all, before trying. */
export function lockSupport(input: {
  platform: Platform;
  hasWebAuthn: boolean;
  hasPlatformAuthenticator: boolean;
  isSecureContext: boolean;
  hostname: string;
}): LockFailure | undefined {
  // WebAuthn needs https (or localhost) and a domain name, never an IP address.
  if (!input.isSecureContext || /^(\d+\.){3}\d+$|^\[|:/.test(input.hostname)) return "origin";
  if (!input.hasWebAuthn) return input.platform.inApp ? "inApp" : "unsupported";
  if (!input.hasPlatformAuthenticator) return input.platform.inApp ? "inApp" : "noPlatform";
  return undefined;
}

/** The one line for a failure, worded for this phone. */
export function failureLine(failure: LockFailure, platform: Platform): MessageKey {
  switch (failure) {
    case "cancelled":
      // iOS reports a passkey app's refusal as a cancel when the person closes its error sheet.
      return platform.os === "ios" ? "lock.fail.cancelledIos" : "lock.fail.cancelled";
    case "provider":
      return platform.os === "ios" ? "lock.fail.providerIos" : platform.os === "android" ? "lock.fail.providerAndroid" : "lock.fail.provider";
    case "noPlatform":
      return "lock.fail.noPlatform";
    case "exists":
      return "lock.fail.exists";
    case "origin":
      return "lock.fail.origin";
    case "unsupported":
      return "lock.fail.unsupported";
    case "inApp":
      // A plain web view has no name to show.
      return platform.inApp === "webview" || !platform.inApp ? "lock.fail.inAppGeneric" : "lock.fail.inApp";
    case "failed":
      return "lock.fail.failed";
  }
}
