import { Show } from "solid-js";

import type { AgentSummary, BackgroundTask } from "../../model/types";
import { WorkingMark } from "../Mark";
import { Icon } from "../Icon";
import { workSummary } from "./work-summary";

/** The agents and background commands at work, pinned under the thread's header; a tap opens their list. */
export function AgentsBar(props: { agents: AgentSummary[]; background?: BackgroundTask[]; onOpen: () => void }) {
  const working = () => props.agents.filter(agent => agent.status === "running");
  const running = () => (props.background ?? []).filter(task => task.status === "running");
  const summary = () => workSummary(working().length, running().length);
  // The one that started last: what the newest piece of work is doing.
  const latest = () => {
    const agent = working().at(-1);
    return agent ? agent.line ?? agent.description : running().at(-1)?.label;
  };
  return (
    <Show when={summary()}>
      {text => (
        <button class="agentsbar" aria-haspopup="dialog" onClick={() => props.onOpen()}>
          <WorkingMark />
          <b>{text()}</b>
          <span class="agentsbar-now">{latest()}</span>
          <Icon name="caretRight" size={12} class="agentsbar-caret" />
        </button>
      )}
    </Show>
  );
}
