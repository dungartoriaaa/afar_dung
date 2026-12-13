import type { ThreadItem } from "../model/types";

const MIN = 60_000;

/**
 * Earlier turns of the demo's release-notes session, with every row Claude Code
 * shows besides prompts and replies: a compaction, MCP tools, an interruption
 * (and the stand-in reply the phone never shows), another session's message, a
 * command typed at the computer with its output, another mod's notice, and a turn an API error ended.
 */
export function demoEarlierTurns(now: number): ThreadItem[] {
  return [
    { kind: "note", id: "e-compact", note: "compacted", text: "", at: now - 95 * MIN },
    { kind: "user", id: "e-u1", text: "Check what changed since 0.3.2 before we write anything.", at: now - 60 * MIN, from: "phone" },
    { kind: "thinking", id: "e-th1", text: "List the merged pull requests first, then read the log for anything merged without one.", at: now - 60 * MIN, took: 4 },
    { kind: "step", id: "e-st1", tool: "mcp__github__list_pull_requests", title: "mcp__github__list_pull_requests", status: "done", at: now - 59 * MIN },
    { kind: "step", id: "e-st2", tool: "mcp__planner__update_plan", title: "mcp__planner__update_plan", status: "done", at: now - 59 * MIN },
    { kind: "claude", id: "e-c1", markdown: "Eleven pull requests merged since **0.3.2**. Two have no description, so I'll read their diffs.", at: now - 58 * MIN },
    { kind: "step", id: "e-st3", tool: "Bash", title: "Ran git log --oneline v0.3.2..HEAD", status: "done", detail: "14 commits", at: now - 57 * MIN },
    { kind: "note", id: "e-stop", note: "interrupted", text: "", at: now - 56 * MIN },
    { kind: "claude", id: "e-c2", markdown: "No response requested.", at: now - 56 * MIN },
    {
      kind: "note", id: "e-msg", note: "message", from: "Docs pass",
      text: "The docs build is green again. Release notes can link to /changelog now.", at: now - 31 * MIN,
    },
    { kind: "claude", id: "e-c3", markdown: "Noted. The release notes will link to `/changelog`.", at: now - 30 * MIN },
    { kind: "user", id: "e-cmd", text: "/afar status", isCommand: true, at: now - 25 * MIN, from: "computer" },
    { kind: "note", id: "e-out", note: "output", text: "afar: 1 phone paired · relay connected", at: now - 25 * MIN },
    { kind: "note", id: "e-notice", note: "notice", from: "notes", text: "This mod is now loaded.", at: now - 24 * MIN },
    { kind: "user", id: "e-u2", text: "Group the changes by area.", at: now - 22 * MIN, from: "phone" },
    {
      kind: "note", id: "e-error", note: "error", detail: "overloaded",
      text: '529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}', at: now - 21 * MIN,
    },
  ];
}
