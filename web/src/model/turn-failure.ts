// How a turn that ended on an API error reads (a `turn.note` of kind `error`): the error's kind as Claude Code names
// it, the HTTP status where the engine's details start with one ("529 {…}", "API Error: 529 …"), and whether the
// kind may clear on its own (the engine's word for rate limits, overloads and server errors). Pure, for the thread.

/** The kinds this phone names; any other reads as a plain API error. */
export type FailureKind =
  | "rate_limit" | "overloaded" | "server_error" | "authentication_failed" | "billing_error" | "invalid_request" | "model_not_found"
  | "max_output_tokens";

const KINDS = new Set<string>(["rate_limit", "overloaded", "server_error", "authentication_failed", "billing_error", "invalid_request",
  "model_not_found", "max_output_tokens"]);
/** Kinds the engine says may clear on their own. */
const PASSING = new Set<string>(["rate_limit", "overloaded", "server_error"]);
const STATUS = /^(?:API Error:?\s*)?\(?([45]\d\d)\b/i;

export interface Failure {
  kind?: FailureKind;
  status?: number;
  /** It may clear on its own: sending again later can work. */
  mayPass: boolean;
}

/** The error a note tells of: `kind` its `detail`, `details` its text. */
export function failureOf(kind: string | undefined, details: string): Failure {
  const status = STATUS.exec(details.trim())?.[1];
  return {
    ...(kind !== undefined && KINDS.has(kind) && { kind: kind as FailureKind }),
    ...(status !== undefined && { status: Number(status) }),
    mayPass: kind !== undefined && PASSING.has(kind),
  };
}
