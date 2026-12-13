import { icons, type IconName } from "./icons";

/**
 * One Phosphor glyph, sized by `size` (px) and coloured by `currentColor`.
 * Decorative unless `label` is given; then it is announced as an image.
 */
export function Icon(props: { name: IconName; size?: number; class?: string; label?: string }) {
  return (
    <span
      class={props.class ? `icon ${props.class}` : "icon"}
      style={{ "--icon": `${props.size ?? 18}px` }}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
      innerHTML={icons[props.name]}
    />
  );
}
