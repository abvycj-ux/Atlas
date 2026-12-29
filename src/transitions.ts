import { flushSync } from "react-dom";

// A single shared capture travels from the actual clicked tile to the whole
// window. Only two frames are rendered by React, Chromium interpolates them.
let active: ViewTransition | undefined;
export function navigateWithCover(
  enabled: boolean,
  back: boolean,
  find: () => HTMLElement | null,
  update: () => void,
) {
  if (
    !enabled ||
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.hidden
  ) {
    update();
    return;
  }
  if (active) {
    active.skipTransition();
    update();
    return;
  }
  const root = document.documentElement;
  const full = () => document.querySelector<HTMLElement>(".app");
  const from = back ? full() : find();
  if (!from) {
    update();
    return;
  }
  const bounds = from.getBoundingClientRect();
  if (!bounds.width || bounds.bottom <= 0 || bounds.top >= innerHeight) {
    update();
    return;
  }
  root.dataset.zoom = back ? "out" : "in";
  from.style.viewTransitionName = "artwork";
  let to: HTMLElement | null = null;
  const transition = document.startViewTransition(() => {
    from.style.removeProperty("view-transition-name");
    flushSync(update);
    to = back ? find() : full();
    if (to) to.style.viewTransitionName = "artwork";
    else transition.skipTransition();
  });
  active = transition;
  transition.ready.catch(() => {});
  const cleanup = () => {
    from.style.removeProperty("view-transition-name");
    to?.style.removeProperty("view-transition-name");
    delete root.dataset.zoom;
    active = undefined;
  };
  transition.finished.then(cleanup, cleanup);
}
