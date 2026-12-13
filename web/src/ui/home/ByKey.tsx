import { For, createMemo, type JSX } from "solid-js";

/**
 * A list keyed by `key` rather than by object: the home lists are worked out
 * anew on every session update, and a row or project must keep its place, its
 * state ("Show N more") and its DOM through that.
 */
export function ByKey<T>(props: { each: readonly T[]; key: (item: T) => string; children: (item: () => T) => JSX.Element }) {
  const byKey = createMemo(() => new Map(props.each.map(item => [props.key(item), item])));
  return (
    <For each={[...byKey().keys()]}>
      {key => {
        // A row leaving keeps its last value until it is gone.
        let last = byKey().get(key)!;
        return props.children(() => (last = byKey().get(key) ?? last));
      }}
    </For>
  );
}
