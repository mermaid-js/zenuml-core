import type { KeyboardEvent } from "react";

const FIELD = ".editable-span-base";

/**
 * Keeps the keyboard focus on a text field after Enter or Escape ends its
 * edit. A commit can redraw the overlays and remount the field, which drops
 * the focus to the body; the HTML view keeps it. The new field is found by
 * its place among the overlay fields, which a text edit does not change.
 */
export function keepFocusAfterEdit(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Enter" && event.key !== "Escape") return;
  const layer = event.currentTarget;
  const field = (event.target as Element).closest?.(".editable-span-editing");
  if (!field) return;
  const index = [...layer.querySelectorAll(FIELD)].indexOf(field);
  if (index < 0) return;
  // The remount comes a render or two after the key: watch a few frames.
  let frames = 30;
  const check = () => {
    const active = document.activeElement;
    if (!active || active === document.body) {
      layer.querySelectorAll<HTMLElement>(FIELD)[index]?.focus();
      return;
    }
    if (active !== field || !field.isConnected) return;
    if (--frames > 0) requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}
