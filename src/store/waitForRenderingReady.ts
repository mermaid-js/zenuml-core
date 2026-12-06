import { atom, type createStore } from "jotai";
import { committedRenderRevisionAtom, renderingReadyAtom } from "./Store";

type Store = ReturnType<typeof createStore>;

/**
 * Resolve once the diagram has finished mounting.
 *
 * `renderingReadyAtom` turns true when every lifeline has reported itself
 * ready. A caller can also require that React has committed a given revision.
 * The wait is: subscribe, kick off the render, and resolve on the
 * first notification that finds the atom true.
 *
 * `store.sub` returns an unsubscribe function (jotai
 * `esm/vanilla/internals.d.mts`: `sub: (atom, listener) => () => void`).
 * Calling it is what keeps a long-lived instance from accumulating one
 * listener per render — the reason this wait lives in its own module with its
 * own test rather than inline in ZenUml.doRender, which cannot be exercised
 * without mounting React.
 *
 * @param store   the instance's jotai store
 * @param beginRender  writes the new code; called after the subscription is in
 *                     place so no readiness notification can be missed
 */
export function waitForRenderingReady(
  store: Store,
  beginRender: () => void,
  revision = 0,
  needsLifelines = true,
): Promise<void> {
  const ready = atom(
    (get) =>
      get(committedRenderRevisionAtom) >= revision &&
      (!needsLifelines || get(renderingReadyAtom)),
  );
  return new Promise((resolve) => {
    // Held in an object rather than a `let` the listener closes over, so the
    // unsubscribe is reachable from the listener without depending on jotai
    // never invoking it synchronously from within `sub`.
    const subscription: { off?: () => void } = {};
    const stopWhenReady = () => {
      if (store.get(ready)) {
        subscription.off?.();
        resolve();
      }
    };
    subscription.off = store.sub(ready, stopWhenReady);
    beginRender();
    // A notification only arrives when the atom's value CHANGES. Rendering a
    // document with no participants leaves it true throughout (0 lifelines ===
    // 0 participants), so without this check the wait would never end.
    stopWhenReady();
  });
}
