import { For, onCleanup, type JSX } from "solid-js";

import { modKey, panelWidth, setPanelWidth } from "../../app/desktop";
import { t } from "../../i18n";
import { clampPanel, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, type PanelTab } from "../../model/desk";
import { Icon } from "../Icon";
import type { IconName } from "../icons";

export interface PanelTabInfo {
  id: PanelTab;
  label: string;
  icon: IconName;
}

/** Pixels an arrow key moves the panel's edge. */
const KEY_STEP = 16;

/**
 * The desktop's side panel beside a session: tabs at the top, the chosen one
 * below, and an edge to drag (or move with the arrow keys) between 340 and
 * 520 px. While dragging only the edge's line moves, by transform, at most
 * once a frame; the panel takes the width when the drag ends, so the
 * transcript is laid out once, not on every frame.
 */
export function SidePanel(props: {
  tabs: PanelTabInfo[];
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  onClose: () => void;
  children: JSX.Element;
}) {
  let stopDrag: (() => void) | undefined;
  onCleanup(() => stopDrag?.());

  const onDown = (e: PointerEvent & { currentTarget: HTMLElement }) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const startX = e.clientX;
    const startWidth = panelWidth();
    let x = startX;
    let frame = 0;
    handle.setPointerCapture(e.pointerId);
    document.documentElement.classList.add("is-resizing");
    const move = (m: PointerEvent) => {
      x = m.clientX;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        handle.style.transform = `translateX(${startWidth - clampPanel(startWidth + startX - x)}px)`;
      });
    };
    const end = () => {
      cancelAnimationFrame(frame);
      setPanelWidth(startWidth + startX - x, true);
      stopDrag?.();
    };
    stopDrag = () => {
      handle.style.transform = "";
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      document.documentElement.classList.remove("is-resizing");
      stopDrag = undefined;
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };
  const onEdgeKey = (e: KeyboardEvent) => {
    const next = { ArrowLeft: panelWidth() + KEY_STEP, ArrowRight: panelWidth() - KEY_STEP, Home: PANEL_MIN, End: PANEL_MAX }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setPanelWidth(next, true);
  };
  const onTabKey = (e: KeyboardEvent, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = props.tabs[(index + step + props.tabs.length) % props.tabs.length];
    if (!next) return;
    props.onTab(next.id);
    queueMicrotask(() => document.getElementById(`panel-tab-${next.id}`)?.focus());
  };

  return (
    <aside class="desk-panel" aria-label={t("desk.panel")}>
      <div
        class="desk-edge"
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t("desk.resizePanel")}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        aria-valuenow={panelWidth()}
        onPointerDown={onDown}
        onKeyDown={onEdgeKey}
        onDblClick={() => setPanelWidth(PANEL_DEFAULT, true)}
      />
      <header class="desk-panel-head">
        <div class="desk-tabs" role="tablist" aria-label={t("desk.panel")}>
          <For each={props.tabs}>
            {(tab, index) => (
              <button
                id={`panel-tab-${tab.id}`}
                class="desk-tab"
                role="tab"
                aria-selected={props.tab === tab.id}
                aria-controls="panel-body"
                tabIndex={props.tab === tab.id ? 0 : -1}
                onClick={() => props.onTab(tab.id)}
                onKeyDown={e => onTabKey(e, index())}
              >
                <Icon name={tab.icon} size={15} />
                <span>{tab.label}</span>
              </button>
            )}
          </For>
        </div>
        <button class="ib" aria-label={t("desk.closePanel")} data-tip={`${t("desk.closePanel")} · ${modKey}+.`} onClick={props.onClose}>
          <Icon name="x" size={17} />
        </button>
      </header>
      <div id="panel-body" class="desk-panel-body" role="tabpanel" aria-labelledby={`panel-tab-${props.tab}`}>
        {props.children}
      </div>
    </aside>
  );
}
