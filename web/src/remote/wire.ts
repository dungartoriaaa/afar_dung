import type { Message } from "@afar/protocol";

/** A protocol message as a sender writes it: everything but the version, which `send` adds. */
export type Outgoing = Message extends infer M ? (M extends { v: 1 } ? Omit<M, "v"> : never) : never;
