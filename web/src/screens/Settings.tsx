import { For, Match, Show, Switch as Choose, createSignal } from "solid-js";

import {
  disableNotifications,
  enableNotifications,
  prefs,
  pushState,
  setPreviews,
  setPushKind,
  showTestNotification,
} from "../app/notifications";
import { installNow, promptInstall } from "../app/install";
import { platform, systemBrowser } from "../app/platform";
import { passkeyProblem } from "../app/lock";
import { activeRoom, clientOf, mode, pairedComputers, remote, unpairComputer } from "../app/remote";
import { back, navigate } from "../app/router";
import { removalNotice } from "../remote/self-revoke";
import { enterSends, setEnterSends } from "../app/enter-sends";
import { setTheme, theme } from "../app/theme";
import { localeChoice, t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { isDirectOn, isTurnOn, setDirectOn, setTurnOn } from "../remote/direct-prefs";
import { pushHint } from "../model/push-hints";
import type { PushKind } from "../remote/prefs";
import { clearRecentPrompts, recentPrompts } from "../remote/recent-prompts";
import { ConnectionLine } from "../ui/ConnectionLine";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icons";
import { isPlainHttp } from "../model/plain-http";
import { InAppBanner } from "../ui/InAppBanner";
import { isPrivateTab } from "../app/private-tab";
import { InstallSheet } from "../ui/InstallSheet";
import { LanguageSheet, choiceName } from "../ui/LanguageSheet";
import { LockSettings } from "../ui/LockSettings";
import { PullRefresh } from "../ui/PullRefresh";

import { AfarUpdateRow } from "../ui/AfarUpdateRow";
import { PairedPhones } from "../ui/PairedPhones";
import { ComputerAccounts } from "../ui/ComputerAccounts";
import { ScanView } from "../ui/ScanView";
import { Segmented } from "../ui/Segmented";
import { Switch } from "../ui/Switch";
import "../styles/sessions.css";
import "../styles/settings.css";

const KINDS: { kind: PushKind; icon: IconName; label: MessageKey }[] = [
  { kind: "decision", icon: "handWaving", label: "settings.notify.needs" },
  { kind: "done", icon: "checkCircle", label: "settings.notify.done" },
  { kind: "error", icon: "warningCircle", label: "settings.notify.errors" },
  { kind: "usage", icon: "timer", label: "settings.notify.usage" },
];

/** Where WebRTC is missing (some apps' browsers), the direct link cannot be made at all. */
const canDirect = typeof RTCPeerConnection !== "undefined";

/** A path's address as the person knows it: host and port. */
function hostOf(relay: string): string {
  try {
    return new URL(relay).host;
  } catch {
    return relay;
  }
}

/** This phone's settings: the paired computers, notifications, security, the direct link, language, theme, unpairing. */
export function Settings() {
  const computer = () => remote.computer()?.name ?? "";
  // The demo keeps no pairing: it lists its own computer.
  const listed = () => (mode === "live" ? pairedComputers().map(c => ({ room: c.room, name: c.computer })) : [{ room: "", name: computer() }]);
  const isSeveral = () => listed().length > 1;
  const isShown = (room: string) => mode !== "live" || room === activeRoom();
  /** Each listed computer's client, shown or in the background; the demo's own. */
  const clientFor = (room: string) => (mode === "live" ? clientOf(room) : remote);
  const isPushOn = () => prefs().isPushOn && pushState() !== "denied";
  const canToggle = () => !["install", "updateIos", "inApp", "unsupported", "denied"].includes(pushState());
  const isPlain = isPlainHttp();
  const [isInstallOpen, setInstallOpen] = createSignal(false);
  const [testLine, setTestLine] = createSignal<MessageKey>();
  const install = () => (installNow() === "prompt" ? void promptInstall() : setInstallOpen(true));
  const sendTest = async () => setTestLine((await showTestNotification()) ? "settings.notify.testSent" : "settings.notify.testFailed");
  // Whether the phone's screen lock can be used here; checked again on a pull, after one is set. A signal, not a
  // resource: one read under the app's Suspense blanks the whole page until it settles.
  const [lockProblem, setLockProblem] = createSignal<Awaited<ReturnType<typeof passkeyProblem>>>();
  const [isCheckingLock, setCheckingLock] = createSignal(true);
  const recheckScreenLock = async () => {
    setCheckingLock(true);
    try {
      setLockProblem(await passkeyProblem());
    } finally {
      setCheckingLock(false);
    }
  };
  void recheckScreenLock();
  const [isScanning, setScanning] = createSignal(false);
  const [isLanguageOpen, setLanguageOpen] = createSignal(false);

  /** Unpairs that computer; once none is left, the app starts again on the welcome screen. */
  const unpair = async (room: string) => {
    if (mode === "live") {
      if (!await unpairComputer(room)) navigate({ name: "home" }, { replace: true });
    } else {
      await remote.unpair();
      location.replace(`/${location.search}`);
    }
  };

  let list: HTMLElement | undefined;

  return (
    <div class="screen settings">
      <header class="bar">
        <div class="bar-side">
          <button class="ib" aria-label={t("thread.back")} data-tip={t("thread.back")} onClick={back}>
            <Icon name="caretLeft" size={20} />
          </button>
        </div>
        <div class="bar-title">
          <b>{t("settings.title")}</b>
        </div>
        <div class="bar-side end" />
      </header>

      <main class="list" ref={list}>
        <InAppBanner />
        <section aria-labelledby="set-computer">
          <h2 id="set-computer" class="group-label">{t(isSeveral() ? "settings.computers" : "settings.computer")}</h2>
          <div class="set-card">
            <For each={listed()}>
              {listedComputer => (
                <>
                  <div class="set-row">
                    <span class="set-icon"><Icon name="laptop" size={17} /></span>
                    <span class="set-text">
                      <b>{listedComputer.name}</b>
                      <Show when={isShown(listedComputer.room)}><ConnectionLine /></Show>
                    </span>
                  </div>
                  {/* Only the shown computer is connected, so its key is the one at hand. */}
                  <Show when={isShown(listedComputer.room)}>
                    <div class="set-row">
                      <span class="set-icon"><Icon name="shieldCheck" size={17} /></span>
                      <span class="set-text">{t("settings.fingerprint")}</span>
                      <span class="set-value mono">{remote.computer()?.fingerprint}</span>
                    </div>
                    {/* Each relay the computer is reachable on, in order, and the one in use now (remote/relay-paths.ts). */}
                    <For each={remote.paths?.() ?? []}>
                      {path => (
                        <div class="set-row sub">
                          <span class="set-icon"><Icon name="plugs" size={16} /></span>
                          <span class="set-text mono">{hostOf(path.relay)}</span>
                          <span class="set-value">{t(path.state === "inUse" ? "settings.pathInUse" : path.state === "standby" ? "settings.pathStandby" : "settings.pathDown")}</span>
                        </div>
                      )}
                    </For>
                  </Show>
                  {/* A newer Afar this computer installs in one step when asked (protocol `afar.update`). */}
                  <AfarUpdateRow client={clientFor(listedComputer.room)} computer={listedComputer.name} />
                </>
              )}
            </For>
            {/* A private tab forgets the pairing when it closes (app/private-tab.ts). */}
            <Show when={isPrivateTab()}>
              <div class="set-row">
                <span class="set-icon"><Icon name="eyeSlash" size={17} /></span>
                <span class="set-text">
                  {t("private.title")}
                  <small>{t("private.settings")}</small>
                </span>
              </div>
            </Show>
            <button class="set-row" type="button" onClick={() => setScanning(true)}>
              <span class="set-icon"><Icon name="scan" size={17} /></span>
              <span class="set-text">{t("settings.pairAnother")}</span>
            </button>
          </div>
          <Show when={isScanning()}>
            <ScanView onClose={() => setScanning(false)} />
          </Show>
        </section>

        <PairedPhones />

        <ComputerAccounts />

        {/* Adding to the Home Screen: needed for notifications on iPhone, a full-screen app elsewhere. */}
        <Show when={!isPlain && ["prompt", "ios", "android", "samsung"].includes(installNow())}>
          <section aria-labelledby="set-install">
            <h2 id="set-install" class="group-label">{t("settings.thisPhone")}</h2>
            <div class="set-card">
              <button class="set-row" type="button" onClick={install}>
                <span class="set-icon"><Icon name="deviceMobile" size={17} /></span>
                <span class="set-text">
                  {t(installNow() === "prompt" ? "settings.installPrompt" : "settings.install")}
                  <small>{t(platform.os === "ios" ? "settings.installHintIos" : "settings.installHint")}</small>
                </span>
                <Icon name="caretRight" size={14} />
              </button>
            </div>
            <InstallSheet way={installNow()} isOpen={isInstallOpen()} onClose={() => setInstallOpen(false)} />
          </section>
        </Show>

        <Show when={!isPlain}>
        <section aria-labelledby="set-notify">
          <h2 id="set-notify" class="group-label">{t("settings.notifications")}</h2>
          <div class="set-card">
            <div class="set-row">
              <span class="set-icon" classList={{ on: isPushOn() }}><Icon name="bell" size={17} /></span>
              <span class="set-text">{t("settings.notifications")}</span>
              <Switch
                isOn={isPushOn()}
                isDisabled={!canToggle()}
                label={t("settings.notifications")}
                onChange={isOn => void (isOn ? enableNotifications() : disableNotifications())}
              />
            </div>
            <Show when={isPushOn()}>
              {KINDS.map(row => (
                <div class="set-row sub">
                  <span class="set-icon"><Icon name={row.icon} size={16} /></span>
                  <span class="set-text">{t(row.label)}</span>
                  <Switch
                    isOn={prefs().kinds.includes(row.kind)}
                    label={t(row.label)}
                    onChange={isOn => void setPushKind(row.kind, isOn)}
                  />
                </div>
              ))}
              <button class="set-row sub" type="button" onClick={() => void sendTest()}>
                <span class="set-icon"><Icon name="bell" size={16} /></span>
                <span class="set-text">{t("settings.notify.test")}</span>
              </button>
              <div class="set-row sub">
                <span class="set-icon"><Icon name="eye" size={16} /></span>
                <span class="set-text">
                  {t("settings.notify.previews")}
                  <small>{t("settings.notify.previewsHint")}</small>
                </span>
                <Switch isOn={prefs().hasPreviews} label={t("settings.notify.previews")} onChange={isOn => void setPreviews(isOn)} />
              </div>
            </Show>
          </div>
          <Show when={pushHint(pushState(), platform)}>
            {hint => <p class="set-hint">{t(hint(), { computer: computer(), browser: systemBrowser(platform.os) })}</p>}
          </Show>
          <Show when={isPushOn() && testLine()}>{line => <p class="set-hint" role="status">{t(line())}</p>}</Show>
          {/* One push subscription per browser, made with one computer's key: notifications follow the shown one. */}
          <Show when={isSeveral() && canToggle()}>
            <p class="set-hint">{t("settings.notify.follows", { computer: computer() })}</p>
          </Show>
        </section>
        </Show>

        <Show when={mode === "live"}>
        <section aria-labelledby="set-security">
          <h2 id="set-security" class="group-label">{t("settings.security")}</h2>
          <LockSettings computer={computer()} problem={lockProblem()} isChecking={isCheckingLock()} />
        </section>

        {/* The direct link (docs/direct-link.md): on by default; TURN only when the person asks. */}
        <section aria-labelledby="set-connection">
          <h2 id="set-connection" class="group-label">{t("settings.connection")}</h2>
          {/* On plain http (model/plain-http.ts) the https-only rows are left out, and this says why. */}
          <Show when={isPlain}>
            <div class="set-card">
              <div class="set-row">
                <span class="set-icon"><Icon name="info" size={17} /></span>
                <span class="set-text">
                  {t("plainHttp.title")}
                  <small>{location.host}</small>
                </span>
              </div>
            </div>
            <p class="set-hint">{t("settings.plainHttpHint")}</p>
          </Show>
          <div class="set-card">
            <div class="set-row">
              <span class="set-icon" classList={{ on: isDirectOn() }}><Icon name="lightning" size={17} /></span>
              <span class="set-text">
                {t("settings.direct")}
                <small>{t("settings.directHint")}</small>
              </span>
              <Switch isOn={canDirect && isDirectOn()} isDisabled={!canDirect} label={t("settings.direct")} onChange={setDirectOn} />
            </div>
            <Show when={canDirect && isDirectOn()}>
              <div class="set-row sub">
                <span class="set-icon"><Icon name="plugs" size={16} /></span>
                <span class="set-text">
                  {t("settings.turn")}
                  <small>{t("settings.turnHint")}</small>
                </span>
                <Switch isOn={isTurnOn()} label={t("settings.turn")} onChange={setTurnOn} />
              </div>
            </Show>
          </div>
          <Show when={!canDirect}><p class="set-hint">{t("settings.directUnsupported")}</p></Show>
        </section>
        </Show>

        <section aria-labelledby="set-look">
          <h2 id="set-look" class="group-label">{t("settings.appearance")}</h2>
          <div class="set-card">
            <button class="set-row" aria-haspopup="dialog" onClick={() => setLanguageOpen(true)}>
              <span class="set-icon"><Icon name="translate" size={17} /></span>
              <span class="set-text">{t("settings.language")}</span>
              <span class="set-choice">
                {choiceName(localeChoice())}
                <Icon name="caretRight" size={14} />
              </span>
            </button>
            <div class="set-row">
              <span class="set-icon"><Icon name="circleHalf" size={17} /></span>
              <span class="set-text">{t("settings.theme")}</span>
              <Segmented
                label={t("settings.theme")}
                value={theme()}
                options={[
                  { value: "system", label: t("settings.theme.system") },
                  { value: "light", label: t("settings.theme.light") },
                  { value: "dark", label: t("settings.theme.dark") },
                ]}
                onChange={setTheme}
              />
            </div>
          </div>
          <LanguageSheet isOpen={isLanguageOpen()} onClose={() => setLanguageOpen(false)} />
        </section>

        {/* What Enter does in the composers, by device until chosen here (app/enter-sends.ts). */}
        <section aria-labelledby="set-writing">
          <h2 id="set-writing" class="group-label">{t("settings.writing")}</h2>
          <div class="set-card">
            <div class="set-row">
              <span class="set-icon"><Icon name="arrowUp" size={17} /></span>
              <span class="set-text">
                {t("settings.enterSends")}
                <small>{t(enterSends() ? "settings.enterSendsOn" : "settings.enterSendsOff")}</small>
              </span>
              <Switch isOn={enterSends()} label={t("settings.enterSends")} onChange={setEnterSends} />
            </div>
          </div>
        </section>

        {/* The composer's Recent prompts, kept on this phone alone. */}
        <section aria-labelledby="set-recent">
          <h2 id="set-recent" class="group-label">{t("settings.recent")}</h2>
          <div class="set-card">
            <div class="set-row">
              <span class="set-icon"><Icon name="clockCounterClockwise" size={17} /></span>
              <span class="set-text">
                {t("settings.recentRow")}
                <small>{recentPrompts().length ? t("settings.recentCount", { count: recentPrompts().length }) : t("settings.recentNone")}</small>
              </span>
              <button class="set-clear" disabled={!recentPrompts().length} onClick={clearRecentPrompts}>
                <Icon name="trash" size={15} />
                {t("settings.recentClear")}
              </button>
            </div>
          </div>
        </section>

        <section aria-labelledby="set-about">
          <h2 id="set-about" class="group-label">{t("settings.about")}</h2>
          <div class="set-card">
            <div class="set-row">
              <span class="set-icon"><Icon name="info" size={17} /></span>
              <span class="set-text">{t("settings.version")}</span>
              <span class="set-value mono">{__AFAR_VERSION__} · {__AFAR_BUILD__}</span>
            </div>
          </div>
        </section>

        <section class="set-end">
          <Show when={removalNotice()}>{key => <p role="status">{t(key())}</p>}</Show>
          <div class="set-card">
            <For each={listed()}>
              {listedComputer => (
                <UnpairRow
                  label={isSeveral() ? t("settings.unpairFrom", { computer: listedComputer.name }) : t("settings.unpair")}
                  computer={listedComputer.name}
                  onUnpair={() => unpair(listedComputer.room)}
                />
              )}
            </For>
          </div>
        </section>
      </main>
      {/* Besides the computer's sessions, a pull reloads what this screen lists: its paired phones, and whether a screen lock is set now. */}
      <PullRefresh scroller={() => list} onRefresh={() => {
        remote.loadPhones();
        void recheckScreenLock();
      }} />
    </div>
  );
}

/** One computer's unpair row, which asks first. */
function UnpairRow(props: { label: string; computer: string; onUnpair: () => Promise<void> }) {
  const [isConfirming, setConfirming] = createSignal(false);
  const [isUnpairing, setUnpairing] = createSignal(false);
  const [failed, setFailed] = createSignal(false);

  const unpair = async () => {
    setUnpairing(true);
    try {
      setFailed(false);
      await props.onUnpair();
    } catch {
      setFailed(true);
    } finally { setUnpairing(false); }
  };

  return (
    <Choose>
      <Match when={!isConfirming()}>
        <button class="set-row danger" onClick={() => setConfirming(true)}>
          <span class="set-icon"><Icon name="plugs" size={17} /></span>
          <span class="set-text">{props.label}</span>
        </button>
      </Match>
      <Match when={isConfirming()}>
        <div class="set-confirm" role="alertdialog" aria-label={props.label}>
          <p>{t("settings.unpairConfirm", { computer: props.computer })}</p>
          <Show when={failed()}><p role="alert">{t("settings.forgetFailed")}</p></Show>
          <div class="set-confirm-actions">
            <button class="ghost" onClick={() => setConfirming(false)}>{t("common.cancel")}</button>
            <button class="cta danger" disabled={isUnpairing()} onClick={() => void unpair()}>
              <Icon name="plugs" size={17} />
              {t("settings.unpairAction")}
            </button>
          </div>
        </div>
      </Match>
    </Choose>
  );
}
