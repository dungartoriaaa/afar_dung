import { createSignal, type Accessor } from "solid-js";
import type { Message } from "@afar/protocol";

import type { Account, EnvironmentId, HandOffMode, HandOffProgress, StartEnvironment } from "../model/types";
import type { Outgoing } from "./wire";
import { newId } from "../model/ids";

// "Continue on another account": the computer's Claude Code profiles, and the
// ask to copy or move a session to one, resumed there if the person wants. The
// computer answers once, after copying, checking and opening the terminal; a
// computer whose Afar is older never answers, so the ask ends in "no-answer".

/** Copying a long transcript, checking it byte for byte and opening a terminal can take a while. */
const ANSWER_WAIT_MS = 60_000;

/** The computer's accounts as the phone shows them. */
export function accountsFrom(m: Extract<Message, { type: "accounts.list" }>): Account[] {
  return m.accounts.map(a => ({
    id: a.accountId,
    label: a.label,
    ...(a.email !== undefined && { email: a.email }),
    ...(a.organization !== undefined && { organization: a.organization }),
    isOrganization: a.isOrganization === true,
    isDefault: a.isDefault === true,
    ...(a.isPreferred === true && { isPreferred: true }),
  }));
}

const ENVIRONMENTS = new Set<string>(["desktop", "terminal", "vscode"]);

/** Where the computer can start a new session, of the places this phone knows; none from a computer that does not say. */
export function environmentsFrom(m: Extract<Message, { type: "accounts.list" }>): StartEnvironment[] {
  return (m.environments ?? []).filter(e => ENVIRONMENTS.has(e.id)).map(e => ({
    id: e.id as EnvironmentId,
    canStart: e.canStart,
    ...(e.reason !== undefined && { reason: e.reason }),
    isDefault: e.isDefault === true,
  }));
}

/** `onRestarted` runs before the answer settles, so the new session's placeholder is in place before the phone jumps to it. */
export function handOffControls(send: (message: Outgoing) => Promise<unknown>, onRestarted: (sessionId: string, fromSessionId: string) => void) {
  const [accounts, setAccounts] = createSignal<Account[]>([]);
  /** The computer starts a new session under any of its accounts (`session.new` with `account`); an older one does not. */
  const [canStart, setCanStart] = createSignal(false);
  /** Where it starts one (`session.new` with `environment`); empty from a computer that does not take one. */
  const [environments, setEnvironments] = createSignal<StartEnvironment[]>([]);
  const waiters = new Map<string, { sessionId: string; settle: (progress: HandOffProgress) => void }>();

  function handOff(sessionId: string, accountId: string, mode: HandOffMode, restart: boolean, confirmed = false): Accessor<HandOffProgress> {
    const [progress, setProgress] = createSignal<HandOffProgress>({ step: "copying" });
    const requestId = newId();
    const timer = setTimeout(() => settle(requestId, { step: "failed", reason: "no-answer" }), ANSWER_WAIT_MS);
    waiters.set(requestId, {
      sessionId,
      settle: next => {
        clearTimeout(timer);
        setProgress(next);
      },
    });
    // Answered once on the computer: never sent again, since a retry could copy twice.
    void send({ type: "session.handoff", requestId, sessionId, accountId, mode, restart, ...(confirmed && { confirmed: true }) });
    return progress;
  }

  function settle(requestId: string, progress: HandOffProgress) {
    const waiter = waiters.get(requestId);
    waiters.delete(requestId);
    waiter?.settle(progress);
  }

  /** Takes the accounts and the answers to this phone's asks; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type === "accounts.list") {
      setAccounts(accountsFrom(message));
      setCanStart(message.canStart === true);
      setEnvironments(environmentsFrom(message));
      return true;
    }
    if (message.type === "session.continued") {
      const waiter = waiters.get(message.requestId);
      if (!waiter) return false;
      if (message.isRestarted) onRestarted(message.sessionId, waiter.sessionId);
      settle(message.requestId, { step: "done", newSessionId: message.sessionId, isRestarted: message.isRestarted === true });
      return true;
    }
    if (message.type === "session.refused" && waiters.has(message.requestId)) {
      settle(message.requestId, { step: "failed", reason: message.reason });
      return true;
    }
    return false;
  }

  return {
    accounts: accounts as Accessor<Account[]>, canStart: canStart as Accessor<boolean>,
    environments: environments as Accessor<StartEnvironment[]>, handOff, receive,
    loadAccounts: () => void send({ type: "accounts.get" }),
  };
}
