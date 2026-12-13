import { onMount } from "solid-js";

import { t } from "../../i18n";
import { TITLE_MAX, cleanTitle } from "../../model/session-actions";

/**
 * A session's name, ready to change in place, as Claude Desktop renames in its sidebar: the name selected,
 * Enter saves, Escape puts it back, and leaving the field saves only a changed name.
 */
export function RenameField(props: { title: string; class: string; onDone: (title: string | undefined) => void }) {
  // The sidebar refreshes as sessions work. The open editor owns its draft until it closes.
  const original = props.title;
  let field: HTMLInputElement | undefined;
  let isDone = false;
  const finish = (title: string | undefined) => {
    if (isDone) return;
    isDone = true;
    props.onDone(title);
  };
  const save = () => {
    const title = cleanTitle(field?.value ?? "");
    finish(title !== undefined && title !== original && title !== props.title ? title : undefined);
  };
  onMount(() => {
    field?.focus();
    field?.select();
  });
  return (
    <input
      ref={field}
      class={props.class}
      type="text"
      value={original}
      maxLength={TITLE_MAX}
      enterkeyhint="done"
      aria-label={t("actions.renameLabel", { title: props.title })}
      onKeyDown={e => {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(undefined);
        }
      }}
      onBlur={save}
    />
  );
}
