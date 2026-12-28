import { cn } from "@/utils/cn";
import type { CSSProperties, ReactNode } from "react";

export interface SplitSlotProps {
  kind: "icon" | "color";
  filled: boolean;
  /** aria-label of the button, e.g. "Set icon (Database)". */
  label: string;
  expanded?: boolean;
  onOpen: () => void;
  /** Delete or Backspace on a filled slot. The pickers' none item also clears. */
  onClear: () => void;
  /** Slot content: the icon or the colour square. */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** A participant editor slot: one button; Delete clears a filled slot. */
export function SplitSlot(props: SplitSlotProps) {
  const isIcon = props.kind === "icon";
  return (
    <div
      className={cn("inline-flex items-stretch", props.className)}
      style={props.style}
    >
      <button
        type="button"
        aria-label={props.label}
        aria-expanded={props.expanded}
        onClick={props.onOpen}
        onKeyDown={(e) => {
          if (props.filled && (e.key === "Delete" || e.key === "Backspace")) {
            e.preventDefault();
            e.stopPropagation();
            props.onClear();
          }
        }}
        className={cn(
          "zu-press flex items-center justify-center shrink-0 box-border cursor-pointer bg-white text-gray-700 focus:outline-none focus-visible:shadow-zu-focus rounded-zu-md",
          props.expanded && "ring-1 ring-sky-500",
          isIcon ? "w-7 h-7" : "w-6 h-6",
          props.filled
            ? "border border-gray-300 hover:border-sky-500"
            : "border border-dashed border-gray-400 text-gray-400 hover:border-sky-500 hover:text-sky-600",
        )}
      >
        {props.children}
      </button>
    </div>
  );
}

/** A picker's first item: clears the slot, the same as Delete on it. */
export function PickerNone(props: {
  label: string;
  /** The slot is empty: none is the current choice. */
  pressed: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      data-picker-none
      aria-pressed={props.pressed}
      onClick={props.onPick}
      className="zu-press w-full h-7 box-border flex items-center gap-1.5 px-2 rounded-zu-md border border-dashed border-gray-300 bg-white text-[12px] text-gray-700 cursor-pointer hover:bg-gray-100 focus-visible:outline-none focus-visible:shadow-zu-focus"
    >
      <span aria-hidden="true" className="text-gray-500">
        ∅
      </span>
      {props.label}
    </button>
  );
}
