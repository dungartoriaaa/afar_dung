import { For } from "solid-js";

/** A small set of exclusive choices; the selected pill slides between them. */
export function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const index = () => Math.max(0, props.options.findIndex(o => o.value === props.value));
  return (
    <div
      class="seg"
      role="radiogroup"
      aria-label={props.label}
      style={{ "--n": props.options.length, "--i": index() }}
    >
      <i class="seg-pill" aria-hidden="true" />
      <For each={props.options}>
        {option => (
          <button
            type="button"
            role="radio"
            aria-checked={option.value === props.value}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  );
}
