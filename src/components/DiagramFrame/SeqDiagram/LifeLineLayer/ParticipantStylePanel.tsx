import { useCommitCode } from "@/store/useCommitCode";
import type { TrackedEdit } from "@/store/trackEvent";
import {
  codeAtom,
  diagramElementAtom,
  participantPreviewAtom,
  insertableParticipantsAtom,
  rootContextAtom,
  selectedAtom,
} from "@/store/Store";
import {
  formatParticipantDeclaration,
  readParticipantDeclaration,
  setParticipantStyleChecked,
  type ParticipantUpdates,
} from "@/utils/participantStyleTransform";
import { insertParticipantIntoDsl } from "@/utils/participantInsertTransform";
import { renameParticipantInDsl } from "@/utils/participantRenameTransform";
import { RootContext } from "@/parser";
import { OrderedParticipants } from "@/parser/OrderedParticipants";
import { cn } from "@/utils";
import { usePopoverPresence } from "@/components/common/usePopoverPresence";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useRef, useState } from "react";
import { FloatingPortal } from "@floating-ui/react";
import { useActiveSurface } from "@/store/interaction/useCan";
import { ARCHETYPES, PRESET_COLORS } from "./participantEditor/palette";
import { SplitSlot } from "./participantEditor/SplitSlot";
import { ColorPicker } from "./participantEditor/ColorPicker";
import { ArchetypeGlyph, TypePicker } from "./participantEditor/TypePicker";
import {
  useParticipantDrafts,
  type DraftField,
} from "./participantEditor/useParticipantDrafts";
import {
  usePickerPlacement,
  VIEWPORT_MARGIN,
  type Anchor,
  type Picker,
} from "./participantEditor/usePickerPlacement";
import { useFollowPress } from "./participantEditor/useFollowPress";

// Offsets from the participant box (D14), matching the Split-* canvas boards.
const ICON_SLOT = { dx: -14, dy: 6 };
const COLOR_SLOT = { dx: -12, dy: 8, size: 24 };
const PILL_TOP = -32;
const NAME_ROW_GAP = 8;
const rowInputClass =
  "h-zu-control box-border rounded-zu-md border border-solid px-1.5 text-[13px] text-gray-900 bg-white placeholder:text-gray-500 focus:outline-none focus:shadow-zu-focus";
const glyph = (body: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    className="w-4 h-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    aria-hidden="true"
  >
    {body}
  </svg>
);

export const ParticipantStylePanel = () => {
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();
  const rootContext = useAtomValue(rootContextAtom);
  const participants = useAtomValue(insertableParticipantsAtom);
  const [selected, setSelectedRaw] = useAtom(selectedAtom);
  const diagramElement = useAtomValue(diagramElementAtom);
  const themeClasses = Array.from(diagramElement?.classList ?? [])
    .filter((name) => name.startsWith("theme-"))
    .join(" ");
  // The editor shows while its interaction state is current (ADR 0002): the
  // editor flag is on, one participant is selected and no drag runs. The
  // surface also hides in a static render and under a text edit.
  const surface = useActiveSurface();
  const openFor =
    surface?.kind === "participantEditor" ? surface.participant : null;
  const isOpen = openFor !== null;
  // P2: the editor stays mounted for its 120 ms exit animation.
  const presence = usePopoverPresence(isOpen);
  // The selected participant's box, in viewport coordinates.
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const liveParticipantName = selected[0] ?? null;
  const lastParticipantName = useRef<string | null>(null);
  if (liveParticipantName) lastParticipantName.current = liveParticipantName;
  // During the exit animation the selection may already be gone; the last
  // name keeps every piece where it was.
  const participantName =
    liveParticipantName ??
    (presence.mounted ? lastParticipantName.current : null);

  const ordered = participantName
    ? OrderedParticipants(rootContext).find((p) => p.name === participantName)
    : null;
  const declaration = participantName
    ? readParticipantDeclaration(rootContext, participantName)
    : null;
  const currentType = declaration?.type ?? ordered?.type ?? null;
  const currentColor =
    (declaration?.color ?? ordered?.color)?.toLowerCase() ?? null;
  const currentStereotype = declaration?.stereotype ?? "";

  const drafts = useParticipantDrafts(participantName, declaration);

  // Picker open state lives here so Escape in a picker closes only it (D11).
  const [openPicker, setOpenPicker] = useState<Picker | null>(null);
  const [stereotypeEditing, setStereotypeEditing] = useState(false);
  const setPreview = useSetAtom(participantPreviewAtom);
  useEffect(() => {
    setOpenPicker(null);
    setStereotypeEditing(false);
  }, [participantName, isOpen]);
  // A hover preview never outlives the selection (D12).
  useEffect(() => {
    if (!isOpen) setPreview(null);
  }, [isOpen, setPreview]);

  useEffect(() => {
    if (openFor && diagramElement) {
      const el = diagramElement.querySelector(
        `[data-participant-id="${openFor}"]`,
      ) as HTMLElement | null;
      if (el) {
        const { top, left, right, bottom } = el.getBoundingClientRect();
        setAnchor({ top, left, right, bottom });
      }
    } else if (!presence.mounted) {
      setAnchor(null);
    }
    // `code` re-anchors the editor after an edit moves the participant box;
    // `selected` after a reselect of the same name. The anchor outlives the
    // open state by one exit animation.
  }, [openFor, selected, diagramElement, code, presence.mounted]);

  const placement = usePickerPlacement(anchor, openPicker);

  const { setSelected } = useFollowPress({
    diagramElement,
    isOpen,
    participantName,
    selected,
    setSelected: setSelectedRaw,
  });

  if (!presence.mounted || !participantName || !anchor) {
    return null;
  }

  const close = () => setSelected([]);

  const updateCode = (next: string, edit?: TrackedEdit) => {
    if (next !== code) commitCode(next, edit);
  };

  // Changes apply immediately and the panel stays open, so several edits can
  // be made in one visit. An inferred participant gets its declaration line
  // written first, then the update is applied to that line.
  const applyStyle = (updates: ParticipantUpdates): boolean => {
    let workingCode = code;
    let workingRoot = rootContext;
    if (!declaration) {
      workingCode = insertParticipantIntoDsl({
        code: workingCode,
        rootContext,
        insertIndex: participants.findIndex((p) => p.name === participantName),
        name: participantName,
        type: "default",
        materializeExisting: true,
      });
      workingRoot = RootContext(workingCode);
    }
    const result = setParticipantStyleChecked(
      workingCode,
      workingRoot,
      participantName,
      updates,
    );
    if ("error" in result) {
      drafts.setStyleError(result.error);
      return false;
    }
    drafts.setStyleError(null);
    updateCode(result.code);
    return true;
  };

  const commitName = (): boolean =>
    drafts.commitName(
      (draft) =>
        renameParticipantInDsl(code, rootContext, participantName, draft),
      (result) => {
        updateCode(result.code, {
          action: "participant_renamed",
          label: "editor",
        });
        // The selection must use the parser's canonical identity.
        setSelected([result.name]);
      },
    );

  const onEnterBlur = (commit: () => boolean, field: DraftField) => ({
    onBlur: () => {
      commit();
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        // Discard the draft and close; the blur on unmount must not commit.
        drafts.discard(field);
        close();
        return;
      }
      if (e.key === "Enter") {
        // A rejected draft keeps focus, its text and the error alert.
        e.preventDefault();
        commit();
      }
      // Keep other keys from reaching the canvas shortcuts.
      e.stopPropagation();
    },
  });
  const nameHandlers = onEnterBlur(commitName, "name");
  const labelHandlers = onEnterBlur(
    () => drafts.commitLabel(applyStyle),
    "label",
  );
  const stereotypeHandlers = onEnterBlur(
    () => drafts.commitStereotype(applyStyle),
    "stereotype",
  );

  const error = drafts.nameError ?? drafts.styleError;
  const centerX = (anchor.left + anchor.right) / 2;
  const nameRowWidth = placement.nameRowWidth;
  const nameRowLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(
      centerX - nameRowWidth / 2,
      window.innerWidth - nameRowWidth - VIEWPORT_MARGIN,
    ),
  );

  // Keyboard users keep their place: closing a picker by pick, clear or
  // Escape returns focus to the slot button that opened it.
  const closePicker = (picker?: Picker) => {
    setOpenPicker(null);
    if (picker)
      panelRef.current
        ?.querySelector<HTMLElement>(
          `[data-editor-slot="${picker}"] button[aria-label^="Set "]`,
        )
        ?.focus();
  };
  const pick = (picker: Picker, updates: ParticipantUpdates) => {
    setPreview(null);
    closePicker(picker);
    applyStyle(updates);
  };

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
      presence: placement.typePresence,
      style: {
        left: anchor.left + ICON_SLOT.dx,
        top: anchor.top + ICON_SLOT.dy,
      },
      glyph: currentType ? (
        <ArchetypeGlyph typeKey={currentType} />
      ) : (
        glyph(
          <>
            <rect x="4" y="4" width="16" height="16" rx="3" />
            <circle cx="9" cy="9" r="1.5" />
            <path d="M20 15l-4-4-8 9" />
          </>,
        )
      ),
    },
    {
      picker: "color",
      kind: "color",
      value: currentColor,
      label: `Set color (${colorName ?? "none"})`,
      clear: "Remove colour",
      presence: placement.colorPresence,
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
        glyph(<path d="M7 17L17 7" />)
      ),
    },
  ] as const;
  const showStereotypeInput = stereotypeEditing || !!currentStereotype;

  return (
    <FloatingPortal>
      <div className="zenuml">
        {/* One root owns every piece so the click-away `contains()` check
            covers them all. It spans the viewport without catching pointer
            events; each piece opts back in. */}
        <div
          ref={panelRef}
          role="dialog"
          data-interaction-surface="participantEditor"
          aria-label={`Edit participant ${participantName}`}
          className={cn(
            "participant-style-panel group fixed inset-0 pointer-events-none text-gray-700",
            presence.state === "exit" && "[&_*]:!pointer-events-none",
            themeClasses,
          )}
          style={{ zIndex: 50 }}
          data-testid="participant-style-panel"
          onPointerDown={(e) => {
            // A press elsewhere in the editor closes an open picker.
            const target = e.target as Element;
            if (openPicker && !target.closest("[data-editor-slot]")) {
              closePicker();
            }
          }}
        >
          {/* Dims the whole diagram, selected box included. First child, so
              every editor piece stacks above it. Never catches pointer
              events: click-away and reselect still reach the diagram. */}
          <div
            aria-hidden="true"
            data-testid="participant-editor-mask"
            className={cn(
              "absolute inset-0 pointer-events-none bg-slate-900/[0.32]",
              presence.state === "exit" && "zu-fade-exit",
            )}
          />
          {showStereotypeInput ? (
            <div
              className="absolute pointer-events-auto h-zu-control min-w-[104px] box-border flex items-center justify-center gap-0.5 px-2 rounded-full border border-solid border-gray-300 bg-white text-[12px] text-gray-900 focus-within:shadow-zu-focus"
              style={{
                left: centerX,
                top: anchor.top + PILL_TOP,
                transform: "translateX(-50%)",
              }}
            >
              <label
                htmlFor="zenuml-participant-stereotype"
                className="sr-only"
              >
                Stereotype
              </label>
              <span className="text-gray-500" aria-hidden="true">
                «
              </span>
              <input
                id="zenuml-participant-stereotype"
                type="text"
                value={drafts.stereotypeDraft}
                size={Math.max(drafts.stereotypeDraft.length, 8)}
                autoFocus={stereotypeEditing && !currentStereotype}
                onChange={(e) => {
                  drafts.setStereotypeDraft(e.target.value);
                  drafts.setStyleError(null);
                }}
                onBlur={() => {
                  stereotypeHandlers.onBlur();
                  setStereotypeEditing(false);
                }}
                onKeyDown={(e) => {
                  stereotypeHandlers.onKeyDown(e);
                  // An erased stereotype turns back into the placeholder.
                  if (e.key === "Enter" && !drafts.stereotypeDraft.trim()) {
                    setStereotypeEditing(false);
                  }
                }}
                className="h-5 box-border border-0 px-0.5 bg-transparent text-[12px] text-center text-gray-900 focus:outline-none"
              />
              <span className="text-gray-500" aria-hidden="true">
                »
              </span>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Add stereotype"
              className="zu-press zu-press-offset absolute -translate-x-1/2 pointer-events-auto h-zu-control min-w-[104px] box-border px-3 rounded-full border border-dashed border-slate-400 bg-white text-[12px] text-gray-600 cursor-pointer hover:border-sky-500 hover:text-sky-700 focus-visible:outline-none focus-visible:shadow-zu-focus"
              style={{ left: centerX, top: anchor.top + PILL_TOP }}
              onClick={() => setStereotypeEditing(true)}
            >
              «stereotype»
            </button>
          )}

          {slots.map(
            ({ picker, kind, value, label, clear, presence, style, glyph }) => {
              const select = (value: string | null) =>
                pick(picker, { [picker]: value });
              const onClose = () => closePicker(picker);
              return (
                <div
                  key={picker}
                  data-editor-slot={picker}
                  onKeyDown={(e) => {
                    // Escape in a slot or its picker closes only the picker (D11).
                    if (e.key === "Escape" && openPicker) {
                      e.stopPropagation();
                      closePicker(openPicker);
                    }
                  }}
                >
                  <SplitSlot
                    kind={kind}
                    filled={!!value}
                    label={label}
                    clearLabel={clear}
                    expanded={openPicker === picker}
                    onOpen={() =>
                      setOpenPicker((open) => (open === picker ? null : picker))
                    }
                    onClear={() => select(null)}
                    className="absolute pointer-events-auto"
                    style={style}
                  >
                    {glyph}
                  </SplitSlot>
                  {presence.mounted && placement.pickerPos && (
                    <div
                      ref={(el) => {
                        placement.pickerRef.current = el;
                        presence.ref(el);
                      }}
                      className={cn(
                        "absolute z-10 pointer-events-auto",
                        presence.className,
                      )}
                      style={placement.pickerPos}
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
          )}

          {/* Hidden while a picker is open: the picker covers this spot. */}
          {!openPicker && (
            <div
              className="absolute flex flex-col items-center gap-2.5"
              style={{
                // Centred on the (clamped) name row, so the tooltip and the
                // error block share its centre.
                left: nameRowLeft + nameRowWidth / 2,
                top: anchor.bottom + NAME_ROW_GAP,
                transform: "translateX(-50%)",
              }}
            >
              <div
                ref={(el) => {
                  placement.attachNameRow(el);
                  presence.ref(el);
                }}
                data-testid="participant-name-row"
                className={cn(
                  "pointer-events-auto h-8 box-border flex items-center gap-1.5 px-1 bg-white rounded-zu-lg shadow-zu-pop-ring",
                  presence.className,
                )}
              >
                <label htmlFor="zenuml-participant-name" className="sr-only">
                  Name
                </label>
                <input
                  id="zenuml-participant-name"
                  type="text"
                  value={drafts.nameDraft}
                  onChange={(e) => {
                    drafts.setNameDraft(e.target.value);
                    drafts.setNameError(null);
                  }}
                  aria-invalid={drafts.nameError ? true : undefined}
                  {...nameHandlers}
                  className={cn(
                    rowInputClass,
                    "w-[76px] font-semibold",
                    drafts.nameError
                      ? "border-red-600"
                      : "border-transparent hover:border-gray-200",
                  )}
                />
                <span className="text-[12px] text-gray-600">as</span>
                <label htmlFor="zenuml-participant-label" className="sr-only">
                  Display as
                </label>
                <input
                  id="zenuml-participant-label"
                  type="text"
                  value={drafts.labelDraft}
                  placeholder="Display name"
                  onChange={(e) => {
                    drafts.setLabelDraft(e.target.value);
                    drafts.setStyleError(null);
                  }}
                  {...labelHandlers}
                  className={cn(
                    rowInputClass,
                    drafts.labelDraft
                      ? "w-[124px] border-gray-200"
                      : "w-[104px] border-dashed border-slate-300",
                  )}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="pointer-events-auto max-w-[320px] px-2.5 py-1.5 box-border bg-white rounded-zu-md text-[12px] text-red-700 shadow-zu-pop-error"
                >
                  {error}
                </div>
              )}

              <div className="invisible group-hover:visible group-focus-within:visible pointer-events-none px-2 py-[5px] bg-gray-800 rounded-zu-md text-gray-50 text-[11px] font-mono whitespace-pre">
                <code data-testid="participant-dsl-preview">
                  {formatParticipantDeclaration(
                    declaration ?? { name: participantName },
                  )}
                </code>
              </div>
            </div>
          )}
        </div>
      </div>
    </FloatingPortal>
  );
};
