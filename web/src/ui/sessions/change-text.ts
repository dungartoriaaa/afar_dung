import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import type { ChangeReason, SessionAction } from "../../model/session-actions";
import type { EntryState } from "../../model/home";

/** The line over a refusal: what did not happen. */
const NOT_DONE: Record<SessionAction, MessageKey> = {
  rename: "actions.failed.rename", delete: "actions.failed.delete", archive: "actions.failed.archive",
  unarchive: "actions.failed.unarchive",
};

const REFUSALS: Record<ChangeReason, MessageKey> = {
  running: "actions.refused.running",
  "bad-request": "actions.refused.bad-request",
  missing: "actions.refused.missing",
  unsafe: "actions.refused.unsafe",
  "no-desktop": "actions.refused.no-desktop",
  "desktop-unmatched": "actions.refused.desktop-unmatched",
  "no-answer": "actions.refused.no-answer",
  "desktop-refused": "actions.refused.desktop-refused",
  failed: "actions.refused.failed",
  timeout: "actions.refused.timeout",
  "end-first": "actions.refused.end-first",
  "no-archive": "actions.refused.no-archive",
};

export const notDoneText = (action: SessionAction) => t(NOT_DONE[action]);

/** Why the computer did not do it, in plain words. */
export const refusalText = (reason: ChangeReason, computer: string) => t(REFUSALS[reason], { computer });

/**
 * A session whose turn runs now or waits on the person: the computer refuses to delete it, so Delete waits until it is
 * stopped. An idle one is deleted (Claude Desktop keeps an idle session's process open for good); "Active" (a Claude
 * Code without Afar may run it) is left to the computer to judge.
 */
export const isBusy = (state: EntryState) => state === "working" || state === "waiting";
