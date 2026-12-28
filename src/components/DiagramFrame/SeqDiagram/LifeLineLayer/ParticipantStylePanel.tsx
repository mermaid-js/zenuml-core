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
import { cn } from "@/utils/cn";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { FloatingPortal } from "@floating-ui/react";
import { useActiveSurface } from "@/store/interaction/useCan";
import { ARCHETYPES, PRESET_COLORS } from "./participantEditor/palette";
import { SplitSlot } from "./participantEditor/SplitSlot";
import { ColorPicker } from "./participantEditor/ColorPicker";
import { ArchetypeGlyph, TypePicker } from "./participantEditor/TypePicker";

type DraftField = "name" | "stereotype" | "label";
type Picker = "type" | "color";
/** The selected participant's box, in viewport coordinates. */
type Anchor = { top: number; left: number; right: number; bottom: number };
// Pickers open below their slot: type picker right-aligned with the box,
// colour picker starting just left of the colour slot.
const PICKER_TOP = 42;
const TYPE_PICKER_WIDTH = 220;
const COLOR_PICKER_LEFT = -44;
const VIEWPORT_MARGIN = 8;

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

/** A text draft that resyncs from `value` when it or `owner` changes. */
const useDraft = (value: string, owner: unknown) => {
  const [draft, setDraft] = useState("");
  useEffect(() => setDraft(value), [owner, value]);
  return [draft, setDraft, value] as const;
};

export const ParticipantStylePanel = () => {
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();
  const rootContext = useAtomValue(rootContextAtom);
  const participants = useAtomValue(insertableParticipantsAtom);
  const [selected, setSelected] = useAtom(selectedAtom);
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
  // The selected participant's box, in viewport coordinates.
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const participantName = selected[0] ?? null;

  const ordered = participantName
    ? OrderedParticipants(rootContext).find((p) => p.name === participantName)
    : null;
  const declaration = participantName
    ? readParticipantDeclaration(rootContext, participantName)
    : null;
  // A declared participant shows its declaration only: the participant model
  // also takes attributes from later top-level declarations, which the
  // diagram does not draw.
  const currentType = (declaration ? declaration.type : ordered?.type) ?? null;
  const currentColor =
    (declaration ? declaration.color : ordered?.color)?.toLowerCase() ?? null;
  const currentStereotype = declaration?.stereotype ?? "";

  const currentLabel = declaration?.label ?? "";

  // Text fields are committed on Enter/blur, so they keep local drafts that
  // resync whenever the participant or its declaration changes underneath.
  // `participantName` resyncs every draft, so switching to a participant
  // whose value is identical (e.g. both unlabeled) still resets the field.
  const fields = {
    name: useDraft(participantName ?? "", participantName),
    stereotype: useDraft(currentStereotype, participantName),
    label: useDraft(currentLabel, participantName),
  };
  const [nameDraft, setNameDraft] = fields.name;
  const stereotypeDraft = fields.stereotype[0];
  const labelDraft = fields.label[0];
  const [nameError, setNameError] = useState<string | null>(null);
  const [styleError, setStyleError] = useState<string | null>(null);
  // Escape discards the drafts; the blur that follows must not commit them.
  const skipCommitRef = useRef(false);
  useEffect(() => {
    setNameError(null);
    setStyleError(null);
    skipCommitRef.current = false;
  }, [participantName]);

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
    } else {
      setAnchor(null);
    }
    // `code` re-anchors the editor after an edit moves the participant box;
    // `selected` after a reselect of the same name.
  }, [openFor, selected, diagramElement, code]);

  const [pickerPos, setPickerPos] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [nameRowWidth, setNameRowWidth] = useState(0);

  // Pickers open below their slot.
  useLayoutEffect(() => {
    if (!anchor || !openPicker) {
      setPickerPos(null);
      return;
    }
    setPickerPos({
      top: anchor.top + PICKER_TOP,
      left:
        openPicker === "type"
          ? anchor.right - TYPE_PICKER_WIDTH
          : anchor.right + COLOR_PICKER_LEFT,
    });
  }, [anchor, openPicker]);

  // A newly opened picker takes focus: its pressed item, else its first
  // control after the none item. The none item is pressed on an empty slot,
  // but focus still starts on the first real choice.
  const focusedPickerRef = useRef<Picker | null>(null);
  useEffect(() => {
    if (!openPicker || !pickerPos) {
      if (!openPicker) focusedPickerRef.current = null;
      return;
    }
    if (focusedPickerRef.current === openPicker) return;
    focusedPickerRef.current = openPicker;
    const root = pickerRef.current;
    (
      root?.querySelector<HTMLElement>(
        'button[aria-pressed="true"]:not([data-picker-none])',
      ) ?? root?.querySelector<HTMLElement>("button:not([data-picker-none])")
    )?.focus();
  }, [openPicker, pickerPos]);

  // Clamp the open picker to the viewport after it renders.
  useLayoutEffect(() => {
    if (!pickerRef.current || !pickerPos || !anchor) return;
    const picker = pickerRef.current.getBoundingClientRect();
    let { top, left } = pickerPos;
    const margin = VIEWPORT_MARGIN;
    if (left + picker.width > window.innerWidth - margin) {
      left = window.innerWidth - picker.width - margin;
    }
    if (left < margin) left = margin;
    if (top + picker.height > window.innerHeight - margin) {
      top = anchor.top - picker.height - margin; // flip above participant
    }
    if (top !== pickerPos.top || left !== pickerPos.left) {
      setPickerPos({ top, left });
    }
  }, [pickerPos, anchor]);

  // The name row is centred under the box; measure it to clamp it on screen.
  // The row mounts one render after the anchor is set (FloatingPortal renders
  // its children late, and the portal node may still be detached when the
  // ref attaches, so offsetWidth is 0 there) and nothing re-renders this
  // component afterwards. A ResizeObserver on the row reports the real width
  // as soon as the row has layout, and again when the label field flips
  // between empty and filled or the row re-mounts after a picker closes.
  const [nameRowEl, setNameRowEl] = useState<HTMLDivElement | null>(null);
  const attachNameRow = useCallback((node: HTMLDivElement | null) => {
    setNameRowEl(node);
  }, []);
  useLayoutEffect(() => {
    if (!nameRowEl) return;
    const measure = () => setNameRowWidth(nameRowEl.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(nameRowEl);
    return () => observer.disconnect();
  }, [nameRowEl]);

  // A press on a participant can commit a focused draft, and the host can
  // replace the code during a press. The re-render can move the pressed
  // participant away from the pointer (a longer name widens its neighbour) or
  // give it a new node, and the browser then fires no click on it. On the
  // release, select the participant the press started on in those two cases.
  // A release on the unmoved node, or away from it, is left to the browser.
  const latest = useRef({ selected, diagramElement });
  latest.current = { selected, diagramElement };
  useEffect(() => {
    if (!isOpen) return;
    let pending: AbortController | undefined;
    const onDown = ({ target, button }: PointerEvent) => {
      pending?.abort();
      const pressed =
        target instanceof Element && target.closest("[data-participant-id]");
      const id = pressed && pressed.getAttribute("data-participant-id");
      if (button || !id || !latest.current.diagramElement?.contains(pressed))
        return;
      const before = pressed.getBoundingClientRect();
      const done = (pending = new AbortController());
      const options = { capture: true, signal: done.signal };
      const onUp = (up: PointerEvent) => {
        done.abort();
        const { selected, diagramElement } = latest.current;
        const node = pressed.isConnected
          ? pressed
          : diagramElement?.querySelector(
              `[data-participant-id="${CSS.escape(id)}"]`,
            );
        const after = node?.getBoundingClientRect();
        const moved = after && (after.x !== before.x || after.y !== before.y);
        const missed = !(
          up.target instanceof Node && node?.contains(up.target)
        );
        // A kept node may carry a new name by now (a rename during the press).
        const name = node?.getAttribute("data-participant-id");
        if (
          name &&
          selected[0] !== name &&
          (!pressed.isConnected || (missed && moved))
        )
          setSelected([name]);
      };
      document.addEventListener("pointerup", onUp, options);
      document.addEventListener("pointercancel", () => done.abort(), options);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [isOpen, setSelected]);

  if (!isOpen || !participantName || !anchor) {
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
      setStyleError(result.error);
      return false;
    }
    setStyleError(null);
    updateCode(result.code);
    return true;
  };

  const commitName = (): boolean => {
    if (skipCommitRef.current) return true;
    if (nameDraft.trim() === participantName) {
      setNameDraft(participantName);
      setNameError(null);
      return true;
    }
    const result = renameParticipantInDsl(
      code,
      rootContext,
      participantName,
      nameDraft,
    );
    if ("error" in result) {
      setNameError(result.error);
      return false;
    }
    setNameError(null);
    setNameDraft(result.name);
    updateCode(result.code, { action: "participant_renamed", label: "editor" });
    // The selection must use the parser's canonical identity.
    setSelected([result.name]);
    return true;
  };

  const commitStyle = (
    field: "stereotype" | "label",
    draft: string,
    current: string,
  ): boolean => {
    if (skipCommitRef.current) return true;
    const next = draft.trim();
    return next === current || applyStyle({ [field]: next || null });
  };

  // One text field: Enter or blur commits; Escape discards the draft and
  // closes, and the blur on unmount must not commit.
  const field = (name: DraftField, commit: () => boolean) => {
    const [draft, setDraft, value] = fields[name];
    return {
      value: draft,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        setDraft(e.target.value);
        (name === "name" ? setNameError : setStyleError)(null);
      },
      onBlur: () => {
        commit();
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Escape") {
          skipCommitRef.current = true;
          setDraft(value);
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
    };
  };
  const stereotypeField = field("stereotype", () =>
    commitStyle("stereotype", stereotypeDraft, currentStereotype),
  );

  const error = nameError ?? styleError;
  const centerX = (anchor.left + anchor.right) / 2;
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
      // The slot is right-aligned to its anchor point.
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
            className="absolute inset-0 pointer-events-none bg-slate-900/[0.32]"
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
                {...stereotypeField}
                size={Math.max(stereotypeDraft.length, 8)}
                autoFocus={stereotypeEditing && !currentStereotype}
                onBlur={() => {
                  stereotypeField.onBlur();
                  setStereotypeEditing(false);
                }}
                onKeyDown={(e) => {
                  stereotypeField.onKeyDown(e);
                  // An erased stereotype turns back into the placeholder.
                  if (e.key === "Enter" && !stereotypeDraft.trim()) {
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

          {slots.map(({ picker, kind, value, label, style, glyph }) => {
            // Clearing an empty slot only closes its picker: writing `null`
            // would declare an implicit participant.
            const select = (next: string | null) =>
              next === null && !value
                ? closePicker(picker)
                : pick(picker, { [picker]: next });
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
                {openPicker === picker && pickerPos && (
                  <div
                    ref={pickerRef}
                    className="absolute z-10 pointer-events-auto zu-pop-enter"
                    style={pickerPos}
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
          })}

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
                ref={attachNameRow}
                data-testid="participant-name-row"
                className="pointer-events-auto h-8 box-border flex items-center gap-1.5 px-1 bg-white rounded-zu-lg shadow-zu-pop-ring zu-pop-enter"
              >
                <label htmlFor="zenuml-participant-name" className="sr-only">
                  Name
                </label>
                <input
                  id="zenuml-participant-name"
                  type="text"
                  {...field("name", commitName)}
                  aria-invalid={nameError ? true : undefined}
                  className={cn(
                    rowInputClass,
                    "w-[76px] font-semibold",
                    nameError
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
                  {...field("label", () =>
                    commitStyle("label", labelDraft, currentLabel),
                  )}
                  placeholder="Display name"
                  className={cn(
                    rowInputClass,
                    labelDraft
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
