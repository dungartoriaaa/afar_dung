import { For, Show, createSignal, onCleanup, onMount } from "solid-js";

import { activeRoom, remote } from "../app/remote";
import { back, navigate } from "../app/router";
import { t } from "../i18n";
import { startingAccount } from "../model/accounts";
import { defaultEnvironment, environmentChoices, startIn } from "../model/environment";
import { refusalKey } from "../model/folder-name";
import { reachState } from "../model/reach";
import type { StartTarget } from "../model/home";
import { rowsFor, startChoices, startRows } from "../model/start-settings";
import { StatusLine } from "../ui/desktop/StatusLine";
import { Icon } from "../ui/Icon";
import { AccountPicker, accountOptions, environmentOptions } from "../ui/home/AccountPicker";
import { carriesAny, draft, takeDraftPrompt, type Carried } from "../ui/home/draft";
import { homeLists } from "../ui/home/home-lists";
import { ProjectPicker } from "../ui/home/ProjectPicker";
import { StartComposer } from "../ui/home/StartComposer";
import { startPicks } from "../ui/home/start-picks";
import { PullRefresh } from "../ui/PullRefresh";
import { StartingLine } from "../ui/StartingLine";
import { TrustQuestion } from "../ui/TrustQuestion";
import { createAttachments, fileDrop } from "../ui/thread/attachments";
import { DropHint } from "../ui/thread/AttachmentTrays";
import "../styles/home.css";
import "../styles/desktop.css";
import "../styles/new-session.css";

/**
 * A new session's empty thread in one folder (the pen beside a project): the
 * first prompt starts Claude Code there with it, after the trust question
 * Claude Code would ask on the computer, with the model, effort and mode on
 * the status line under the composer (the last ones picked on this computer).
 * Its thread takes this one's place once the computer started it; until then
 * the message shows as on its way, and a refusal says why, with Retry.
 */
export function NewThread() {
  const start = draft();
  // Reloaded: the folder was never in the address. Home again.
  if (!start) {
    queueMicrotask(() => navigate({ name: "home" }, { replace: true }));
    return null;
  }
  const { targets } = homeLists();
  const [target, setTarget] = createSignal<StartTarget>(start.target);
  const [text, setText] = createSignal("");
  /** The prompt on its way, what it carries, and since when. */
  const [sent, setSent] = createSignal<{ prompt: string; at: number; carried?: Carried }>();
  const [isAsking, setAsking] = createSignal(false);
  /** The ask is on its way and the computer has not answered. */
  const [isAwaiting, setAwaiting] = createSignal(false);
  const [refusal, setRefusal] = createSignal<string>();
  const [isPicking, setPicking] = createSignal(false);
  /** The settings the computer offers a new session, and the person's picks, kept per computer. */
  // The rows for where it starts: Claude Desktop and a terminal take different modes.
  const offered = () => rowsFor(remote.projects().settings ?? [], startIn(environments().length ? environment() : undefined));
  /** Offered only by a computer with more than one account that starts sessions under any of them. */
  const accounts = () => (remote.canStartOnAccount() && remote.accounts().length > 1 ? remote.accounts() : []);
  /** The person's pick: an account's id, or with a computer that says where it starts sessions, a place's key. */
  const [picked, setPicked] = createSignal<string>();
  const account = () => {
    const list = accounts();
    return list.find(a => a.id === picked()) ?? startingAccount(list);
  };
  /** Claude Desktop, a terminal per account, VS Code, from a computer that says; empty from an older one. */
  const environments = () => environmentChoices(remote.environments(), remote.accounts());
  // Kept while it is listed, even once it cannot start: the computer's refusal then says why, never another place.
  const environment = () =>
    environments().find(c => c.key === picked()) ?? defaultEnvironment(environments(), remote.environments(), remote.accounts());
  const { settings, pick } = startPicks(activeRoom, offered, start.settings);
  const computerName = () => remote.computer()?.name ?? "";
  const picker = () => {
    if (environments().length) {
      const options = environmentOptions(environments(), remote.accounts(), computerName());
      return { title: t("newThread.where"), options, current: options.find(o => o.key === environment()?.key) };
    }
    const options = accountOptions(accounts());
    return { title: t("newThread.account"), options, current: options.find(o => o.key === account()?.id) };
  };
  let isGone = false;
  onCleanup(() => (isGone = true));
  let body: HTMLElement | undefined;
  // Photos and files for the first message (ui/thread/attachments.tsx): picked, pasted or dropped on the page.
  // Files only where this computer's sessions take them; a new session runs the same Afar.
  const isLive = () => remote.connection() === "live";
  /** The computer answers now: no word of its once-a-minute check while it is connected live. */
  const isReached = () => reachState(remote.connection(), remote.linkTimes(), Date.now(), navigator.onLine) === "live";
  const attachments = createAttachments({
    photos: isLive,
    files: () => (remote.sessions().some(s => s.hasFiles) ? isLive() : undefined),
  });
  // Also once a send failed: the field is free again for the next try.
  const drop = fileDrop(attachments, () => isLive() && (sent() === undefined || refusal() !== undefined));

  async function send(prompt: string, trust?: boolean, carried: Carried | undefined = sent()?.carried) {
    const place = target();
    setRefusal(undefined);
    setText("");
    // A retry or a yes to the trust question keeps the time of the first tap.
    setSent(now => ({ prompt, at: now?.prompt === prompt ? now.at : Date.now(), ...(carriesAny(carried) && { carried }) }));
    // Claude Code would ask on the computer before starting in a folder it has not trusted: asked here first.
    if (place.isTrusted === false && !place.newName && !trust) return setAsking(true);
    setAsking(false);
    setAwaiting(true);
    const where = environments().length ? environment() : undefined;
    const room = activeRoom();
    const result = await remote.openSession(place.path, place.newName, trust, prompt, where ? where.account?.id : account()?.id,
      startChoices(offered(), settings()), carried, startIn(where));
    if (isGone || activeRoom() !== room) return;
    setAwaiting(false);
    if ("sessionId" in result) return navigate({ name: "thread", sessionId: result.sessionId }, { replace: true });
    // The list was older than the computer's answer, or a new folder's name was a folder already there: ask now.
    if (result.reason === "not-trusted" && !trust) return setAsking(true);
    // The message stays, marked as not sent, with the reason and Retry; the field is free for another.
    setRefusal(result.reason);
  }
  /** The prompt goes back into the field, with what it carried, to send again or change. */
  const giveBack = () => {
    setText(sent()?.prompt ?? "");
    const carried = sent()?.carried;
    if (carried) {
      attachments.setPhotos(list => [...carried.photos, ...list]);
      attachments.setFiles(list => [...carried.files, ...list]);
    }
    setSent(undefined);
  };

  /** A failed send leaves: its prompt and what it carried go back into the field, the reason goes. */
  const dismiss = () => {
    setRefusal(undefined);
    giveBack();
  };

  onMount(() => {
    const first = takeDraftPrompt();
    if (first) void send(first.prompt, undefined, first.carried);
    // The settings offered now, and the computer looks up Claude Code meanwhile, so the start waits less.
    else if (remote.projects().status !== "loading") remote.loadProjects();
    // Back from the computer (say, after accepting Bypass permissions there): what it offers now.
    const again = () => document.visibilityState === "visible" && remote.projects().status !== "loading" && remote.loadProjects();
    document.addEventListener("visibilitychange", again);
    addEventListener("focus", again);
    onCleanup(() => {
      document.removeEventListener("visibilitychange", again);
      removeEventListener("focus", again);
    });
  });

  return (
    <div class="screen newthread" onDragOver={drop.onDragOver} onDragLeave={drop.onDragLeave} onDrop={drop.onDrop}>
      <Show when={drop.isDragging()}><DropHint /></Show>
      <header class="hbar">
        <button class="circle" aria-label={t("thread.back")} onClick={back}>
          <Icon name="caretLeft" size={20} />
        </button>
        <div class="hbar-title">
          <b>{t("newSession.title")}</b>
          {/* Where it starts, changeable until the first message goes, as the composer's folder button. */}
          <Show when={sent() === undefined} fallback={<span class="hbar-sub">{remote.computer()?.name} · {target().name}</span>}>
            <button type="button" class="hbar-sub nt-where" aria-haspopup="dialog" aria-label={t("home.startPick")} onClick={() => setPicking(true)}>
              <span>{remote.computer()?.name} · <span class="nt-where-name">{target().name}</span></span>
              <Icon name="caretDown" size={10} />
            </button>
          </Show>
        </div>
        <span aria-hidden="true" />
      </header>

      <main class="nt-body" ref={body}>
        <Show when={sent()} fallback={
          <div class="nt-empty">
            <span class="nt-folder"><Icon name="folderOpen" size={26} /></span>
            <b>{target().name}</b>
            <span class="mono">{target().folder}</span>
            <p>{t("newThread.hint")}</p>
            <Show when={picker().options.length > 0}>
              <AccountPicker title={picker().title} options={picker().options} current={picker().current} onPick={setPicked} />
            </Show>
          </div>
        }>
          {message => (
            <div class="nt-sent">
              <Show when={message().carried?.photos.length}>
                <ul class="nt-photos">
                  <For each={message().carried?.photos}>{photo => <li><img src={photo.url} alt="" /></li>}</For>
                </ul>
              </Show>
              <Show when={message().carried?.files.length}>
                <ul class="nt-files">
                  <For each={message().carried?.files}>{file => <li><Icon name="file" size={14} /><span>{file.name}</span></li>}</For>
                </ul>
              </Show>
              <Show when={message().prompt}><p class="nt-bubble">{message().prompt}</p></Show>
              <Show when={refusal()} fallback={
                <Show when={isAwaiting()}>
                  <span class="send-mark nt-mark" role="status" aria-label={t("bubble.sending")}><Icon name="clock" size={12} /></span>
                </Show>
              }>
                <span class="send-mark nt-mark is-failed">
                  {t("bubble.failed")}
                  <button type="button" class="send-retry" onClick={() => void send(message().prompt)}>
                    <Icon name="retry" size={12} />
                    {t("bubble.retry")}
                  </button>
                  <button type="button" class="send-retry" onClick={dismiss}>
                    <Icon name="x" size={12} />
                    {t("bubble.dismiss")}
                  </button>
                </span>
              </Show>
              <Show when={!isAsking() && !refusal()}>
                <StartingLine at={message().at} computer={remote.computer()?.name ?? ""}
                  waitingFor={isAwaiting() && !isReached() ? remote.computer()?.name ?? "" : undefined} />
              </Show>
            </div>
          )}
        </Show>
        <Show when={isAsking()}>
          <TrustQuestion
            folder={target().folder}
            isHome={target().isHome}
            onNo={() => {
              setAsking(false);
              giveBack();
            }}
            onYes={() => void send(sent()?.prompt ?? "", true)}
          />
        </Show>
        <Show when={refusal()}>
          {reason => <p class="nt-note" role="alert"><Icon name="warningCircle" size={15} />{t(refusalKey(reason()), { computer: remote.computer()?.name ?? "" })}</p>}
        </Show>
      </main>
      <PullRefresh scroller={() => body} onRefresh={() => remote.loadProjects()} />

      <StartComposer
        target={target()}
        text={text()}
        onText={setText}
        onSend={prompt => void send(prompt, undefined, attachments.take())}
        onPick={() => setPicking(true)}
        isFolderInHeader
        canExpand
        attachments={attachments}
        voice={remote}
        isBusy={sent() !== undefined && refusal() === undefined}
        autofocus={!start.prompt}
        footer={
          <StatusLine computer={remote.computer()?.name ?? ""} rows={startRows(offered(), settings())} onSet={pick}
            noHint={remote.projects().status === "loading"} />
        }
      />
      <ProjectPicker isOpen={isPicking()} targets={targets()} current={target()} onPick={setTarget} onClose={() => setPicking(false)} />
    </div>
  );
}
