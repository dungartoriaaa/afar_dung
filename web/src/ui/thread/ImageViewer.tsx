import { For, Match, Show, Switch, createMemo, createSignal, untrack, type Accessor } from "solid-js";
import { Portal } from "solid-js/web";

import { previewOf } from "../../app/photos";
import { t } from "../../i18n";
import type { ImageRef, ImageState } from "../../model/types";
import { Icon } from "../Icon";
import { WorkingMark } from "../Mark";
import { dialogFocus } from "../dialog-focus";
import { savedName, type ViewerEntry } from "./thread-images";
import { clampPan, doubleTap, isDoubleTap, pinch, release, turn, type Box, type Point, type View } from "./viewer-gestures";

const AT_REST: View = { zoom: 1, pan: { x: 0, y: 0 } };

/**
 * Every image of the thread full screen: swipe sideways between them, pinch or
 * double tap to zoom, drag to pan while zoomed, swipe down or Close to leave.
 */
export function ImageViewer(props: {
  entries: ViewerEntry[];
  start: string;
  image: (ref: ImageRef) => Accessor<ImageState>;
  onClose: () => void;
}) {
  const startAt = Math.max(0, props.entries.findIndex(e => e.key === props.start));
  const [index, setIndex] = createSignal(startAt);
  const [view, setView] = createSignal<View>(AT_REST);
  /** The finger's drag at 1x: sideways pages, down closes. */
  const [drag, setDrag] = createSignal<Point>({ x: 0, y: 0 });
  const [isDragging, setDragging] = createSignal(false);
  const count = () => props.entries.length;
  let stage: HTMLDivElement | undefined;

  const box = (): Box => ({ width: stage?.clientWidth ?? window.innerWidth, height: stage?.clientHeight ?? window.innerHeight });
  /** A point relative to the screen's centre, as the zoom math takes it. */
  const fromCentre = (x: number, y: number): Point => ({ x: x - box().width / 2, y: y - box().height / 2 });

  const go = (next: number) => {
    if (next === index()) return;
    setIndex(next);
    setView(AT_REST);
  };
  const close = () => props.onClose();
  // Ask once when the selection changes. Reading the result must not start another fetch.
  const selectedImage = createMemo(() => {
    const entry = props.entries[index()];
    return entry && "ref" in entry ? untrack(() => props.image(entry.ref)) : undefined;
  });
  /** The shown image's address once it is here, to save it from the viewer. */
  const shownUrl = () => {
    const entry = props.entries[index()];
    if (!entry) return undefined;
    if (!("ref" in entry)) return previewOf(entry.photoId);
    const state = selectedImage()?.();
    return state?.status === "ready" ? state.url : undefined;
  };

  // Pointers down now, and what the gesture under way started from.
  const pointers = new Map<number, Point>();
  let gesture: { start: Point; at: number; view: View; distance?: number; center?: Point } | undefined;
  let lastTap: { at: number; point: Point } | undefined;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(a!.x - b!.x, a!.y - b!.y), center: fromCentre((a!.x + b!.x) / 2, (a!.y + b!.y) / 2) };
  };

  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    stage?.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture = { start: { x: e.clientX, y: e.clientY }, at: performance.now(), view: view() };
    if (pointers.size === 2) gesture = { ...gesture, ...spread() };
    setDragging(true);
  };
  const move = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && gesture.distance !== undefined) {
      const now = spread();
      setView(pinch({ ...gesture.view, distance: gesture.distance, center: gesture.center! }, now.distance, now.center, box()));
      return;
    }
    const dx = e.clientX - gesture.start.x, dy = e.clientY - gesture.start.y;
    if (gesture.view.zoom > 1) {
      const pan = { x: gesture.view.pan.x + dx, y: gesture.view.pan.y + dy };
      setView({ zoom: gesture.view.zoom, pan: clampPan(pan, gesture.view.zoom, box()) });
    } else setDrag({ x: dx, y: Math.max(0, dy) });
  };
  const up = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId) || !gesture) return;
    // One finger of a pinch lifted: the other carries on from here.
    if (pointers.size === 1) {
      const [rest] = [...pointers.values()];
      gesture = { start: rest!, at: performance.now(), view: view() };
      return;
    }
    const moved = drag();
    const ms = performance.now() - gesture.at;
    const point = { x: e.clientX, y: e.clientY };
    const isTap = Math.hypot(e.clientX - gesture.start.x, e.clientY - gesture.start.y) < 10 && gesture.distance === undefined;
    gesture = undefined;
    setDragging(false);
    setDrag({ x: 0, y: 0 });
    if (isTap) {
      if (isDoubleTap(lastTap, performance.now(), point)) {
        setView(doubleTap(view(), fromCentre(point.x, point.y), box()));
        lastTap = undefined;
      } else lastTap = { at: performance.now(), point };
      return;
    }
    const outcome = release({ dx: moved.x, dy: moved.y, ms }, view().zoom, box());
    if (outcome === "close") close();
    else go(turn(index(), outcome, count()));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(turn(index(), "next", count()));
    else if (e.key === "ArrowLeft") go(turn(index(), "prev", count()));
  };

  // At rest the backdrop is whole. The stage measures 0 high while the portal mounts, and 0 / 0
  // would leave a NaN that makes the backdrop transparent until the first drag.
  const fade = () => {
    const y = drag().y, height = box().height;
    return y && height ? Math.max(0.35, 1 - y / height) : 1;
  };

  return (
    <Portal>
      <div
        class="viewer"
        role="dialog"
        aria-modal="true"
        aria-label={t("viewer.label")}
        tabIndex={-1}
        ref={el => dialogFocus(el, close)}
        onKeyDown={onKey}
        style={{ "--viewer-fade": fade() }}
      >
        <div
          class="viewer-stage"
          ref={stage}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <div
            class="viewer-track"
            classList={{ "is-dragging": isDragging() }}
            style={{ transform: `translate3d(calc(${-index() * 100}% + ${drag().x}px), ${drag().y}px, 0)` }}
          >
            <For each={props.entries}>
              {(entry, i) => (
                <div class="viewer-slide" style={{ left: `${i() * 100}%` }} aria-hidden={i() !== index()}>
                  {/* Only the image shown and its neighbours are drawn, and fetched. */}
                  <Show when={Math.abs(i() - index()) <= 1}>
                    <Slide entry={entry} image={props.image} view={i() === index() ? view() : AT_REST} />
                  </Show>
                </div>
              )}
            </For>
          </div>
        </div>
        <Show when={count() > 1}>
          <span class="viewer-count tabular" aria-live="polite">
            {t("viewer.position", { index: index() + 1, count: count() })}
          </span>
          <button type="button" class="viewer-turn prev" aria-label={t("viewer.previous")} disabled={index() === 0}
            onClick={() => go(turn(index(), "prev", count()))}>
            <Icon name="caretLeft" size={18} />
          </button>
          <button type="button" class="viewer-turn next" aria-label={t("viewer.next")} disabled={index() === count() - 1}
            onClick={() => go(turn(index(), "next", count()))}>
            <Icon name="caretRight" size={18} />
          </button>
        </Show>
        <Show when={shownUrl()}>
          {url => (
            <a class="viewer-save" href={url()} download={savedName(props.entries[index()]!, index() + 1)}
              aria-label={t("files.download")} title={t("files.download")}>
              <Icon name="downloadSimple" size={18} />
            </a>
          )}
        </Show>
        <button type="button" class="viewer-close" aria-label={t("thread.closePhoto")} onClick={close}>
          <Icon name="x" size={18} />
        </button>
      </div>
    </Portal>
  );
}

/** One image: a sent photo from this app's memory, or the computer's, fetched as it comes near. */
function Slide(props: { entry: ViewerEntry; image: (ref: ImageRef) => Accessor<ImageState>; view: View }) {
  const entry = props.entry;
  const fetch = (): Accessor<ImageState> =>
    "ref" in entry ? props.image(entry.ref) : () => ({ status: "ready", url: previewOf(entry.photoId) ?? "" });
  const [state, setState] = createSignal(fetch());
  const retry = () => setState(() => fetch());
  return (
    <Switch>
      <Match when={state()().status === "ready" && (state()() as { url: string }).url}>
        {url => (
          <img
            src={url()}
            alt=""
            draggable={false}
            style={{ transform: `translate3d(${props.view.pan.x}px, ${props.view.pan.y}px, 0) scale(${props.view.zoom})` }}
          />
        )}
      </Match>
      <Match when={state()().status === "loading"}>
        <span role="img" aria-label={t("thread.imageLoading")}><WorkingMark /></span>
      </Match>
      <Match when={state()().status === "too-large"}>
        <p class="viewer-note">{t("thread.imageTooLarge")}</p>
      </Match>
      <Match when={state()().status === "failed"}>
        <p class="viewer-note">
          {t("thread.imageFailed")}{" "}
          <button type="button" class="step-retry" onClick={retry}>{t("thread.step.retry")}</button>
        </p>
      </Match>
    </Switch>
  );
}
