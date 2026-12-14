/**
 * Development hook: a component drawn in place of the HTML view.
 *
 * The workbench sets it to try other views against a live diagram. It is not
 * exported from the library entry, and with nothing set every ZenUml draws
 * the HTML view as before.
 */
import { useSyncExternalStore, type ComponentType } from "react";

type View = ComponentType<{ naked: boolean }>;
let view: View | null = null;
const listeners = new Set<() => void>();

export function setDiagramView(next: View | null) {
  view = next;
  listeners.forEach((listener) => listener());
}

export const useDiagramView = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => view,
  );
