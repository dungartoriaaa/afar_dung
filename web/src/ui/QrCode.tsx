import { Show, createSignal, onMount } from "solid-js";

import { qrPath } from "./qr-path";

/** Around the code, in modules: two, as the mod's own QR keeps (plugin/src/ui/qr.ts). */
const QUIET = 2;

/**
 * A QR code of `text`, dark on white in both themes so any camera reads it.
 * The encoder (the mod's own, uqr) is fetched only when a code is drawn: only
 * a computer shows one, so phones never download it.
 */
export function QrCode(props: { text: string; label: string }) {
  const [code, setCode] = createSignal<{ size: number; path: string }>();
  onMount(() => {
    void import("uqr").then(({ encode }) => {
      // On a screen the lowest error correction reads well and keeps the code small, as the mod's does.
      const { size, data } = encode(props.text, { ecc: "L", border: 0 });
      setCode({ size, path: qrPath(data) });
    });
  });
  return (
    <div class="qr" role="img" aria-label={props.label}>
      <Show when={code()} fallback={<span class="qr-wait skel" aria-hidden="true" />}>
        {c => (
          <svg viewBox={`${-QUIET} ${-QUIET} ${c().size + QUIET * 2} ${c().size + QUIET * 2}`} shape-rendering="crispEdges" aria-hidden="true">
            <path d={c().path} />
          </svg>
        )}
      </Show>
    </div>
  );
}
