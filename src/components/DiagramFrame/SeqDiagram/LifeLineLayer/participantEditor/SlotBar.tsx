import type { RefObject } from "react";
import { cn } from "@/utils";
import type { usePopoverPresence } from "@/components/common/usePopoverPresence";
import type { ParticipantUpdates } from "@/utils/participantStyleTransform";
import { ARCHETYPES, PRESET_COLORS } from "./palette";
import { SplitSlot } from "./SplitSlot";
import { ColorPicker } from "./ColorPicker";
import { ArchetypeGlyph, TypePicker } from "./TypePicker";
import type { Anchor, Picker } from "./usePickerPlacement";

// Offsets from the participant box (D14), matching the Split-* canvas boards.
const ICON_SLOT = { dx: -14, dy: 6 };
const COLOR_SLOT = { dx: -12, dy: 8, size: 24 };

const SlotGlyph = ({ d }: { d: string }) => (
  <svg
    viewBox="0 0 24 24"
    className="w-4 h-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

type Presence = ReturnType<typeof usePopoverPresence>;

/** The participant editor's type and colour slots, each with its picker. */
export const SlotBar = ({
  anchor,
  participantName,
  currentType,
  currentColor,
  openPicker,
  typePresence,
  colorPresence,
  pickerPos,
  pickerRef,
  togglePicker,
  pick,
  closePicker,
  focusSlot,
  onPickerKeyDown,
}: {
  anchor: Anchor;
  participantName: string;
  currentType: string | null;
  currentColor: string | null;
  openPicker: Picker | null;
  typePresence: Presence;
  colorPresence: Presence;
  pickerPos: { top: number; left: number } | null;
  pickerRef: RefObject<HTMLDivElement | null>;
  togglePicker: (picker: Picker) => void;
  pick: (picker: Picker, updates: ParticipantUpdates) => void;
  closePicker: () => void;
  focusSlot: (picker: Picker) => void;
  onPickerKeyDown: (e: React.KeyboardEvent) => void;
}) => {
  const typeName = currentType
    ? (ARCHETYPES.find(
        ({ key }) => key.toLowerCase() === currentType.toLowerCase(),
      )?.label ?? `@${currentType}`)
    : null;
  const colorName = currentColor
    ? (PRESET_COLORS.find(({ hex }) => hex === currentColor)?.name ??
      currentColor)
    : null;

  const slots = [
    {
      picker: "type",
      kind: "icon",
      value: currentType,
      label: typeName ? `Set icon (${typeName})` : "Set icon",
      clear: "Remove type",
      presence: typePresence,
      style: {
        left: anchor.left + ICON_SLOT.dx,
        top: anchor.top + ICON_SLOT.dy,
      },
      glyph: currentType ? (
        <ArchetypeGlyph typeKey={currentType} />
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="w-4 h-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <circle cx="9" cy="9" r="1.5" />
          <path d="M20 15l-4-4-8 9" />
        </svg>
      ),
    },
    {
      picker: "color",
      kind: "color",
      value: currentColor,
      label: `Set color (${colorName ?? "none"})`,
      clear: "Remove colour",
      presence: colorPresence,
      // The clear half grows into the participant, not away from it.
      style: {
        left: anchor.right + COLOR_SLOT.dx + COLOR_SLOT.size,
        top: anchor.top + COLOR_SLOT.dy,
        transform: "translateX(-100%)",
      },
      glyph: currentColor ? (
        <span
          className="block w-full h-full rounded-zu-sm border-2 border-solid border-white box-border"
          style={{ backgroundColor: currentColor }}
        />
      ) : (
        <SlotGlyph d="M7 17L17 7" />
      ),
    },
  ] as const;
  return slots.map(
    ({ picker, kind, value, label, clear, presence, style, glyph }) => {
      const select = (value: string | null) =>
        pick(picker, { [picker]: value });
      const onClose = () => {
        closePicker();
        focusSlot(picker);
      };
      return (
        <div key={picker} data-editor-slot={picker} onKeyDown={onPickerKeyDown}>
          <SplitSlot
            kind={kind}
            filled={!!value}
            label={label}
            clearLabel={clear}
            expanded={openPicker === picker}
            onOpen={() => togglePicker(picker)}
            onClear={() => select(null)}
            className="absolute pointer-events-auto"
            style={style}
          >
            {glyph}
          </SplitSlot>
          {presence.mounted && pickerPos && (
            <div
              ref={(el) => {
                pickerRef.current = el;
                presence.ref(el);
              }}
              className={cn(
                "absolute z-10 pointer-events-auto",
                presence.className,
              )}
              style={{ top: pickerPos.top, left: pickerPos.left }}
            >
              {picker === "type" ? (
                <TypePicker
                  participantName={participantName}
                  currentType={currentType}
                  onPick={select}
                  onClose={onClose}
                />
              ) : (
                <ColorPicker
                  participantName={participantName}
                  currentColor={currentColor}
                  onPick={select}
                  onClose={onClose}
                />
              )}
            </div>
          )}
        </div>
      );
    },
  );
};
