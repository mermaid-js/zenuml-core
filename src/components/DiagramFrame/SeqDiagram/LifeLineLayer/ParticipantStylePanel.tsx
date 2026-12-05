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
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { FloatingPortal } from "@floating-ui/react";
import {
  useActiveSurface,
  useInteractionExit,
} from "@/store/interaction/useCan";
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

  const currentLabel = declaration?.label ?? "";

  // Text fields are committed on Enter/blur, so they keep local drafts that
  // resync whenever the participant or its declaration changes underneath.
  const [nameDraft, setNameDraft] = useState("");
  const [stereotypeDraft, setStereotypeDraft] = useState("");
  const [labelDraft, setLabelDraft] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [styleError, setStyleError] = useState<string | null>(null);
  // Escape discards the drafts; the blur that follows must not commit them.
  const skipCommitRef = useRef(false);
  // `participantName` is a dependency of every draft so that switching to
  // another participant whose value is identical (e.g. both unlabeled) still
  // resets the field.
  useEffect(() => {
    setNameDraft(participantName ?? "");
    setNameError(null);
    setStyleError(null);
    skipCommitRef.current = false;
  }, [participantName]);
  useEffect(
    () => setStereotypeDraft(currentStereotype),
    [participantName, currentStereotype],
  );
  useEffect(() => setLabelDraft(currentLabel), [participantName, currentLabel]);

  // Escape: discard the field's draft; the blur that follows must not commit.
  const discard = (field: DraftField) => {
    skipCommitRef.current = true;
    if (field === "name") setNameDraft(participantName ?? "");
    else if (field === "stereotype") setStereotypeDraft(currentStereotype);
    else setLabelDraft(currentLabel);
  };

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

  const typePresence = usePopoverPresence(openPicker === "type");
  const colorPresence = usePopoverPresence(openPicker === "color");
  const pickerMounted = typePresence.mounted || colorPresence.mounted;
  const [pickerPos, setPickerPos] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [nameRowWidth, setNameRowWidth] = useState(0);

  // Pickers open below their slot.
  useLayoutEffect(() => {
    if (!anchor || (!openPicker && !pickerMounted)) {
      setPickerPos(null);
      return;
    }
    // A closing picker keeps its last position for the exit frame.
    if (!openPicker) return;
    setPickerPos({
      top: anchor.top + PICKER_TOP,
      left:
        openPicker === "type"
          ? anchor.right - TYPE_PICKER_WIDTH
          : anchor.right + COLOR_PICKER_LEFT,
    });
  }, [anchor, openPicker, pickerMounted]);

  // A newly opened picker takes focus: its first pressed item, else its
  // first control.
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
      root?.querySelector<HTMLElement>('button[aria-pressed="true"]') ??
      root?.querySelector<HTMLElement>("button")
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

  // Outside click on a participant: the panel may re-render the diagram and
  // detach the clicked node before its click event fires, so the reselection
  // is deferred to pointerup and cancelled by any later interaction.
  const pending = useRef<AbortController | null>(null);
  const latest = useRef({ selected, diagramElement, participantName });
  latest.current = { selected, diagramElement, participantName };
  const cancelPending = () => {
    pending.current?.abort();
    pending.current = null;
  };
  const setSelected = (next: string[]) => {
    cancelPending();
    setSelectedRaw(next);
  };
  useEffect(() => () => pending.current?.abort(), []);

  // A press on a participant box can commit a focused draft (the focus
  // change blurs the field), and the commit can re-render the diagram and
  // replace the node under the pointer, which drops the click that would
  // select it. Follow that one press to its end and select the participant
  // on pointerup when its node was replaced; a node that survived gets its
  // own click, and selecting here too would toggle it back off.
  const followPress = (target: Element | null, hit: string) => {
    cancelPending();
    const controller = new AbortController();
    pending.current = controller;
    const options = { capture: true, signal: controller.signal };
    document.addEventListener(
      "pointerup",
      () => {
        if (controller.signal.aborted) return;
        cancelPending();
        const { selected, diagramElement } = latest.current;
        if (
          selected[0] !== hit &&
          !target?.isConnected &&
          diagramElement?.querySelector(`[data-participant-id="${hit}"]`)
        ) {
          setSelectedRaw([hit]);
        }
      },
      options,
    );
    document.addEventListener("pointercancel", cancelPending, options);
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") cancelPending();
      },
      options,
    );
  };
  const participantOf = (target: Element | null) =>
    target
      ?.closest?.("[data-participant-id]")
      ?.getAttribute("data-participant-id") ?? null;

  // Click-away and Escape are the interaction state's (ADR 0002, P3): it
  // blurs a focused draft here first, so the draft commits for the
  // participant it belongs to, then clears the selection. A draft that fails
  // validation is discarded: closing the panel resets every draft and error
  // from the committed declaration.
  useInteractionExit((state, cause) => {
    if (state.kind !== "participantEditor" || cause.type !== "press") return;
    cancelPending();
    const hit = participantOf(cause.target);
    if (hit) followPress(cause.target, hit);
  });

  // A press on another participant no longer exits the editor (ADR 0002,
  // 2026-10-20): the click switches it. The press still needs following for
  // the replaced-node case above.
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const hit = participantOf(target);
      if (!hit || hit === latest.current.participantName) return;
      if (!latest.current.diagramElement?.contains(target)) return;
      followPress(target, hit);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
    // followPress reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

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

  const onEnterBlur = (commit: () => boolean, field: DraftField) => ({
    onBlur: () => {
      commit();
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        // Discard the draft and close; the blur on unmount must not commit.
        discard(field);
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
    () => commitStyle("label", labelDraft, currentLabel),
    "label",
  );
  const stereotypeHandlers = onEnterBlur(
    () => commitStyle("stereotype", stereotypeDraft, currentStereotype),
    "stereotype",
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
      clear: "Remove type",
      presence: typePresence,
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
                value={stereotypeDraft}
                size={Math.max(stereotypeDraft.length, 8)}
                autoFocus={stereotypeEditing && !currentStereotype}
                onChange={(e) => {
                  setStereotypeDraft(e.target.value);
                  setStyleError(null);
                }}
                onBlur={() => {
                  stereotypeHandlers.onBlur();
                  setStereotypeEditing(false);
                }}
                onKeyDown={(e) => {
                  stereotypeHandlers.onKeyDown(e);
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
                  attachNameRow(el);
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
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setNameError(null);
                  }}
                  aria-invalid={nameError ? true : undefined}
                  {...nameHandlers}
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
                  value={labelDraft}
                  placeholder="Display name"
                  onChange={(e) => {
                    setLabelDraft(e.target.value);
                    setStyleError(null);
                  }}
                  {...labelHandlers}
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
