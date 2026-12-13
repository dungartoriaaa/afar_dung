// The Afar mark (design/brand.html): a single-storey "a" whose stem stands a
// hairline apart from the bowl. Geometry matches web/scripts/icons.mjs.

/** The static mark, ink bowl and accent stem, sized by `size` (px). */
export function Logo(props: { size?: number; label?: string }) {
  return (
    <svg
      class="mark"
      viewBox="0 0 100 100"
      width={props.size ?? 20}
      height={props.size ?? 20}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
    >
      <circle class="mark-bowl" cx="43.7" cy="50" r="23" stroke-width="11" />
      <rect class="mark-stem" x="73.8" y="21.5" width="11" height="57" rx="5.5" />
    </svg>
  );
}

/**
 * Afar's working state: the stem travels once around the bowl and comes home,
 * the logo itself in place of a generic spinner. Decorative; pair it with text.
 */
export function WorkingMark(props: { size?: number }) {
  return (
    <svg class="mark working" viewBox="0 0 100 100" width={props.size ?? 14} height={props.size ?? 14} aria-hidden="true">
      <circle class="mark-bowl" cx="43.7" cy="50" r="23" stroke-width="13" />
      <rect class="mark-stem mark-orbit" x="73.8" y="21.5" width="13" height="57" rx="6.5" />
    </svg>
  );
}
