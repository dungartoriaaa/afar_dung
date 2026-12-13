import { createSignal, type Accessor, type Setter } from "solid-js";
import type { Message } from "@afar/protocol";

import type { SessionSettings, SettingRow, SlashCommand, StepDetail } from "../model/types";
import { diffOf } from "./live-state";
import { askPatiently } from "./patience";
import type { Outgoing } from "./wire";

// Session controls the phone asks the computer about: the slash commands it may
// run and the settings it may change. The computer decides both lists (a
// permission mode only where the computer itself could switch to it); the
// phone shows them, and confirms a mode that lets Claude do more first.

type CommandList = Extract<Message, { type: "commands.list" }>;
type ConfigState = Extract<Message, { type: "config.state" }>;
type StepAnswer = Extract<Message, { type: "step.detail" }>;

function commandSource(source: string): SlashCommand["source"] {
  if (source.includes("plugin") || source.includes("mcp")) return "plugin";
  if (source.includes("project")) return "project";
  if (source.includes("user")) return "user";
  return "built-in";
}

/**
 * A value that waited on the computer and is no longer waited for, without
 * becoming the row's value: the person there declined it, or it was refused.
 * Kept until the row waits again or takes that value.
 */
function notApplied(before: SettingRow | undefined, now: Pick<SettingRow, "value" | "pending">): Pick<SettingRow, "notApplied"> {
  if (now.pending !== undefined) return {};
  const missed = before?.pending ?? before?.notApplied;
  return missed !== undefined && missed !== String(now.value) ? { notApplied: missed } : {};
}

/** Each session's last settings and commands, kept with the cache so a thread shows its model and mode at once. */
export type KeptControls = { settings?: Record<string, SessionSettings>; commands?: Record<string, SlashCommand[]> };

export function sessionControls(send: (message: Outgoing) => Promise<unknown>, kept: KeptControls = {}, changed: () => void = () => {}) {
  const settings = new Map<string, [Accessor<SessionSettings>, Setter<SessionSettings>]>();
  const settingsRetries = new Map<string, () => void>();
  const keptCommands = new Map(Object.entries(kept.commands ?? {}));
  const commandWaiters = new Map<string, (list: SlashCommand[]) => void>();
  const commandAsks = new Map<string, Promise<SlashCommand[]>>();
  /** Each session's last list, and the latest of any session of this computer: shown at once while a new one is asked. */
  const knownLists = new Map<string, SlashCommand[]>();
  let latestList: SlashCommand[] | undefined;
  const steps = new Map<string, [Accessor<StepDetail>, Setter<StepDetail>]>();
  const stepKey = (sessionId: string, stepId: string) => JSON.stringify([sessionId, stepId]);

  /** Asks again on each call (each time a thread opens): the model can change on the computer. */
  function settingsOf(sessionId: string): Accessor<SessionSettings> {
    let entry = settings.get(sessionId);
    if (!entry) {
      // Shown as last kept while the computer is asked again.
      const saved = kept.settings?.[sessionId];
      entry = createSignal<SessionSettings>(saved ? { ...saved, status: "ready" } : { status: "loading", rows: [] });
      settings.set(sessionId, entry);
    }
    // Cached rows can be shown immediately. Each opening waits for a fresh answer, even with a cached mode.
    const [get, set] = entry;
    settingsRetries.get(sessionId)?.();
    settingsRetries.set(sessionId, askPatiently(() => void send({ type: "config.get", sessionId }),
      () => settingsRetries.has(sessionId), () => {
        settingsRetries.delete(sessionId);
        set({ status: "unavailable", rows: [] });
      }));
    return get;
  }

  /** One question at a time per session: the sheet and the typeahead share the answer. Kept ones answer at once, and are asked again. */
  function commands(sessionId: string): Promise<SlashCommand[]> {
    const saved = keptCommands.get(sessionId);
    const asking = commandAsks.get(sessionId) ?? ask(sessionId);
    return saved ? Promise.resolve(saved) : asking;
  }

  function ask(sessionId: string): Promise<SlashCommand[]> {
    const answer = new Promise<SlashCommand[]>(resolve => {
      const cancel = askPatiently(() => void send({ type: "commands.get", sessionId }), () => commandWaiters.has(sessionId), () => {
        commandWaiters.delete(sessionId);
        resolve([]);
      });
      commandWaiters.set(sessionId, list => {
        cancel();
        resolve(list);
      });
    }).finally(() => commandAsks.delete(sessionId));
    commandAsks.set(sessionId, answer);
    return answer;
  }

  /** The commands last listed for the session, else for another of this computer's; none before any answer. */
  function knownCommands(sessionId: string): SlashCommand[] | undefined {
    return knownLists.get(sessionId) ?? latestList;
  }

  /**
   * Asked once per row while the app is open. One the computer did not answer
   * in time is forgotten, so opening the row again asks again.
   */
  function stepDetail(sessionId: string, stepId: string, agentId?: string): Accessor<StepDetail> {
    const key = stepKey(sessionId, stepId);
    const held = steps.get(key);
    if (held) return held[0];
    const entry = createSignal<StepDetail>({ status: "loading" });
    steps.set(key, entry);
    askPatiently(() => void send({ type: "step.get", sessionId, stepId, ...(agentId && { agentId }) }),
      () => entry[0]().status === "loading", () => {
        steps.delete(key);
        entry[1]({ status: "unavailable" });
      });
    return entry[0];
  }

  async function setSetting(sessionId: string, key: string, value: string | number | boolean): Promise<void> {
    const entry = settings.get(sessionId);
    // A greyed choice is never sent; the computer would refuse it anyway.
    const row = entry?.[0]().rows.find(r => r.key === key);
    const choice = row?.choices?.find(c => c.value === value);
    if (choice?.disabled !== undefined) return;
    // Sending /fast only requests a change. Keep the last state the engine actually reported.
    if (entry && key !== "fast") {
      const [get, set] = entry;
      // One the computer confirms first waits there; the row keeps the value it has until then.
      const asked = (r: SettingRow): SettingRow => {
        const { notApplied: _, ...rest } = r;
        return choice?.confirm === "computer" ? { ...rest, pending: String(value) } : { ...rest, value };
      };
      const modelChanged = key === "model" && row !== undefined && row.value !== value;
      set({ ...get(), rows: get().rows.map(r => {
        if (r.key === key) return asked(r);
        // The old model's effort is no longer current. The computer will report the new level when it hears it.
        if (modelChanged && r.key === "effort") return { ...r, value: "" };
        return r;
      }) });
    }
    await send({ type: "config.set", sessionId, key, value });
  }

  /** Takes the answers addressed to these controls; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type === "commands.list") {
      const list = (message as CommandList).commands.map(c => ({
        name: c.name,
        description: c.description,
        source: commandSource(c.source),
        takesArgs: false,
      }));
      knownLists.set(message.sessionId, list);
      latestList = list;
      commandWaiters.get(message.sessionId)?.(list);
      commandWaiters.delete(message.sessionId);
      keptCommands.set(message.sessionId, list);
      changed();
      return true;
    }
    if (message.type === "config.state") {
      const state = message as ConfigState;
      settingsRetries.get(state.sessionId)?.();
      settingsRetries.delete(state.sessionId);
      const entry = settings.get(state.sessionId) ?? createSignal<SessionSettings>({ status: "loading", rows: [] });
      settings.set(state.sessionId, entry);
      // A broadcast without figures keeps the last ones.
      const usage = state.usage ? { ...state.usage, limits: state.usage.limits.map(l => ({ ...l })) } : entry[0]().usage;
      const before = new Map(entry[0]().rows.map(row => [row.key, row]));
      entry[1]({
        status: "ready",
        rows: state.rows.map(row => ({
          ...row,
          ...(row.options && { options: [...row.options] }),
          ...(row.choices && { choices: row.choices.map(choice => ({ ...choice })) }),
          ...notApplied(before.get(row.key), row),
        })),
        ...(usage && { usage }),
        ...(state.canHide && { canHide: true }),
      });
      changed();
      return true;
    }
    if (message.type === "step.detail") {
      const answer = message as StepAnswer;
      const key = stepKey(answer.sessionId, answer.stepId);
      // Nothing yet (the call's answer not written, or a hiccup): shown, but asked again next time.
      if (answer.text === undefined && !answer.diff) {
        steps.get(key)?.[1]({ status: "ready", truncated: false });
        steps.delete(key);
        return true;
      }
      steps.get(key)?.[1]({
        status: "ready",
        ...(answer.text !== undefined && { text: answer.text }),
        ...(answer.diff && { diff: diffOf(answer.diff) }),
        truncated: answer.truncated === true || answer.diff?.truncated === true,
      });
      return true;
    }
    return false;
  }

  /** What the cache keeps of the sessions listed: settings the computer gave, and commands. */
  function keep(listed: ReadonlySet<string>): KeptControls {
    const ready = [...settings].filter(([id, [get]]) => listed.has(id) && get().status === "ready").map(([id, [get]]) => [id, get()] as const);
    const saved = Object.fromEntries(Object.entries(kept.settings ?? {}).filter(([id]) => listed.has(id) && !settings.has(id)));
    return {
      settings: { ...saved, ...Object.fromEntries(ready) },
      commands: Object.fromEntries([...keptCommands].filter(([id]) => listed.has(id))),
    };
  }

  return { settingsOf, commands, knownCommands, setSetting, stepDetail, receive, keep };
}
