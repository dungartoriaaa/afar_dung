// Update Afar on a computer from a device (packages/protocol `afar.update`): what the computer offers, and how an
// update it was asked for reads on the device. Pure, so both clients and Settings share it.

/** A released Afar newer than the one the computer runs, which it installs in one step when a device asks. */
export interface AfarUpdate {
  running: string;
  latest: string;
}

/**
 * Why an update did not happen: the computer's reasons, and `timeout` when it never answered. Any reason this
 * device does not know reads as `failed`.
 */
export type UpdateReason = "no-claude" | "not-github" | "busy" | "failed" | "timeout";

/**
 * Where an update stands: sent (`asking`), running on the computer (`updating`), then `reloading` (installed: each
 * session picks up `version` as it goes idle), `current` (nothing newer after all) or `failed`.
 */
export type UpdateProgress =
  | { step: "asking" }
  | { step: "updating" }
  | { step: "reloading"; version: string }
  | { step: "current" }
  | { step: "failed"; reason: UpdateReason };

const REASONS = new Set<string>(["no-claude", "not-github", "busy", "failed"]);

/** The computer's reason as this device knows it; anything new reads as a plain failure. */
export const updateReason = (reason: string | undefined): UpdateReason =>
  (reason !== undefined && REASONS.has(reason) ? reason as UpdateReason : "failed");

/** Whether the update still runs, as far as this device knows. */
export const isUpdating = (progress: UpdateProgress | undefined) => progress?.step === "asking" || progress?.step === "updating";
