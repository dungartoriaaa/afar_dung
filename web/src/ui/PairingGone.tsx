import { Show, createSignal } from "solid-js";

import { activeRoom, remote, unpairComputer } from "../app/remote";
import { navigate } from "../app/router";
import { t } from "../i18n";
import { splitCommand } from "./command-text";
import { Icon } from "./Icon";
import { PairLinkForm } from "./PairLinkForm";
import { ScanView } from "./ScanView";
import "../styles/pair.css";
import "../styles/pairing-gone.css";

/** The commands the steps name, set as the terminal shows them. */
const LINK_COMMAND = "/afar pair link";
const SCAN_COMMAND = "/afar";

function Step(props: { text: string; command: string }) {
  const parts = () => splitCommand(props.text, props.command);
  return (
    <Show when={parts()} fallback={props.text}>
      {p => (
        <>
          {p()[0]}
          <code class="pg-cmd">{p()[1]}</code>
          {p()[2]}
        </>
      )}
    </Show>
  );
}

/**
 * The computer shown no longer knows this device (remote/room-gone.ts): Afar was
 * reset or reinstalled there, or its relay lost its rooms. What the app shows
 * of it is an old copy. Two ways on: pair again, from the computer, or remove it
 * here as Settings' Unpair does.
 */
export function PairingGone() {
  const computer = () => remote.computer()?.name ?? "";
  const [isPairing, setPairing] = createSignal(false);
  const [isScanning, setScanning] = createSignal(false);
  const [isConfirming, setConfirming] = createSignal(false);
  const [isRemoving, setRemoving] = createSignal(false);

  /** Forgets the computer here; with none left the app starts again on the welcome screen, else shows the next. */
  const remove = async () => {
    const room = activeRoom();
    if (!room) return;
    setRemoving(true);
    await unpairComputer(room);
    navigate({ name: "home" }, { replace: true });
  };

  return (
    <section class="pairing-gone" role="alert" aria-labelledby="pairing-gone-title">
      <span class="pg-icon"><Icon name="plugs" size={20} /></span>
      <h2 id="pairing-gone-title" class="pg-title">{t("gone.title", { computer: computer() })}</h2>
      <p class="pg-body">{t("gone.body", { computer: computer() })}</p>
      <Show when={isPairing()}>
        <ol class="pg-steps">
          <li><Step text={t("gone.howLink", { computer: computer() })} command={LINK_COMMAND} /></li>
          <li><Step text={t("gone.howScan")} command={SCAN_COMMAND} /></li>
        </ol>
        <div class="pg-pair">
          <PairLinkForm goLabel={t("scan.linkGo")} isFocused />
          <button class="ghost pg-scan" type="button" onClick={() => setScanning(true)}>
            <Icon name="scan" size={17} />
            {t("welcome.scan")}
          </button>
        </div>
      </Show>
      <Show when={isConfirming()} fallback={
        <div class="pg-actions">
          <Show when={!isPairing()}>
            <button class="cta pg-again" type="button" onClick={() => setPairing(true)}>
              <Icon name="qrCode" size={17} />
              {t("gone.pairAgain")}
            </button>
          </Show>
          <button class="ghost pg-remove" type="button" onClick={() => setConfirming(true)}>
            <Icon name="trash" size={16} />
            {t("gone.remove")}
          </button>
        </div>
      }>
        <div class="pg-confirm" role="alertdialog" aria-label={t("gone.remove")}>
          <p>{t("gone.removeConfirm", { computer: computer() })}</p>
          <div class="pg-actions">
            <button class="ghost" type="button" onClick={() => setConfirming(false)}>{t("common.cancel")}</button>
            <button class="cta danger" type="button" disabled={isRemoving()} onClick={() => void remove()}>
              <Icon name="trash" size={16} />
              {t("gone.removeAction")}
            </button>
          </div>
        </div>
      </Show>
      <Show when={isScanning()}>
        <ScanView onClose={() => setScanning(false)} />
      </Show>
    </section>
  );
}

/** In place of a thread's composer while its computer no longer knows this device: why nothing goes, and the way on. */
export function GoneNote() {
  return (
    <div class="resume-dock gone-note" role="note">
      <Icon name="plugs" size={15} />
      <span class="gone-note-text">{t("gone.composer", { computer: remote.computer()?.name ?? "" })}</span>
      <button class="gone-note-action" type="button" onClick={() => navigate({ name: "home" })}>{t("gone.pairAgain")}</button>
    </div>
  );
}
