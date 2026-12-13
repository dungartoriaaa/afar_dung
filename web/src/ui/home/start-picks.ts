import { createEffect, createMemo, createSignal, on } from "solid-js";

import { keepStartSettings, readStartSettings, type StartSettings } from "../../model/start-settings";
import type { SettingRow } from "../../model/types";

/** Explicit picks belong to this draft. Recheck saved picks whenever the computer's offered rows change. */
export function startPicks(room: () => string | undefined, offered: () => SettingRow[], initial: StartSettings = {}) {
  const [explicit, setExplicit] = createSignal(initial);
  createEffect(on(room, () => setExplicit({}), { defer: true }));
  const settings = createMemo(() => ({ ...readStartSettings(room(), offered()), ...explicit() }));
  function pick(key: string, value: string) {
    setExplicit(now => ({ ...now, [key]: value }));
    keepStartSettings(room(), settings(), offered());
  }
  return { explicit, settings, pick };
}
