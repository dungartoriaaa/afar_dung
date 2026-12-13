import { createSignal, type Accessor } from "solid-js";
import type { Message } from "@afar/protocol";

import { newId } from "../model/ids";
import { isUpdating, updateReason, type AfarUpdate, type UpdateProgress } from "../model/afar-update";
import type { Outgoing } from "./wire";

// Update Afar on one computer from this device (protocol `afar.update`). Its session list says when a newer Afar is
// released and it can install it in one step (`update`); each list says it again, and one without it clears it. The
// ask goes once and is answered by its id (`afar.updating`): `updating` while it installs, then `reloading` once the
// new Afar is in place (each session picks it up as it goes idle), `current`, or `failed` with a reason. An older
// computer lists no update, so it is never asked.

/** How long an update waits for the computer's next answer before it says to check the computer. */
export const UPDATE_WAIT_MS = 180_000;

type Updating = Extract<Message, { type: "afar.updating" }>;

export function afarUpdateControls(send: (message: Outgoing) => Promise<unknown>) {
  const [offer, setOffer] = createSignal<AfarUpdate>();
  const [progress, setProgress] = createSignal<UpdateProgress>();
  /**
   * The last ask: its id, and the release it was offered, whose version a `reloading` without one names. Kept after
   * it settles, so an answer that comes after the wait still shows.
   */
  let asked: { requestId: string; latest: string } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => settle({ step: "failed", reason: "timeout" }), UPDATE_WAIT_MS);
  };

  function settle(next: UpdateProgress) {
    clearTimeout(timer);
    setProgress(next);
  }

  /** Asks the computer to update Afar now; only while its session list offers a release and none runs. */
  function update(): void {
    const release = offer();
    if (!release || isUpdating(progress())) return;
    const requestId = newId();
    asked = { requestId, latest: release.latest };
    setProgress({ step: "asking" });
    wait();
    // Never sent again: the computer refuses a second one while the first runs (`busy`).
    void send({ type: "afar.update", requestId });
  }

  function answer(message: Updating, latest: string) {
    if (message.step === "updating") {
      wait();
      return setProgress({ step: "updating" });
    }
    if (message.step === "reloading") return settle({ step: "reloading", version: message.version ?? latest });
    if (message.step === "current") return settle({ step: "current" });
    settle({ step: "failed", reason: updateReason(message.reason) });
  }

  /** What a session list says of an update shown here: a failure goes with the offer, a result with a newer one. */
  function listed(release: AfarUpdate | undefined) {
    setOffer(release);
    const shown = progress();
    if (!shown || isUpdating(shown)) return;
    if (shown.step === "failed" ? !release : release && (shown.step === "current" || shown.version !== release.latest)) {
      setProgress(undefined);
    }
  }

  /** Takes the answers to this device's ask; false for any other message. A session list is read and left to the rest. */
  function receive(message: Message): boolean {
    if (message.type === "session.list") {
      listed(message.update);
      return false;
    }
    if (message.type !== "afar.updating") return false;
    // Another device's update: nothing to show here.
    if (asked?.requestId === message.requestId) answer(message, asked.latest);
    return true;
  }

  return {
    offer: offer as Accessor<AfarUpdate | undefined>,
    progress: progress as Accessor<UpdateProgress | undefined>,
    update,
    receive,
  };
}
