import { useRequestInlineEdit } from "@/store/interaction/useCan";
import { useCommitCode } from "@/store/useCommitCode";
import { cn } from "@/utils";
import { usePopoverPresence } from "@/components/common/usePopoverPresence";
import { getLineHead, getPrevLine } from "@/utils/StringUtil";
import {
  type MessageArrowType,
  retypeMessageInDsl,
} from "@/utils/messageTypeTransform";
import { wrapMessageInFragment } from "@/utils/messageWrapTransform";
import {
  parseStyleComment,
  toggleMessageStyle,
} from "@/utils/messageStyleToggle";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import {
  codeAtom,
  diagramElementAtom,
  onMessageClickAtom,
  selectedAtom,
  selectedMessageAtom,
  textEditingAtom,
} from "@/store/Store";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  enterMenuAtom,
  exitMenuAtom,
  interactionAtom,
} from "@/store/interaction/interactionAtom";
import { useActiveSurface, useTextEditing } from "@/store/interaction/useCan";
import { FloatingPortal, useFloating } from "@floating-ui/react";

const STYLES = [
  {
    name: "bold",
    content: "B",
    style: "font-bold",
  },
  {
    name: "italic",
    content: "I",
    style: "italic",
  },
  {
    name: "underline",
    content: "U",
    style: "underline",
  },
  {
    name: "strikethrough",
    content: "S",
    style: "line-through",
  },
] as const;
const SUBMENUS = {
  type: ["sync", "async", "return", "creation"],
  wrap: ["alt", "loop", "opt", "par"],
} as const;
type Submenu = keyof typeof SUBMENUS;

const pressable =
  "zu-press rounded-zu-md text-black focus-visible:outline-none focus-visible:shadow-zu-focus";
const toolbarButton = `${pressable} px-2 py-1 text-[11px] uppercase tracking-wide text-center cursor-pointer hover:bg-gray-200`;
const divider = <div className="w-px self-stretch bg-gray-200" />;

/** The message menu: style toggles, rename, retype and wrap commands. */
export const StylePanel = () => {
  const store = useStore();
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();
  const diagramElement = useAtomValue(diagramElementAtom);
  const setOnMessageClick = useSetAtom(onMessageClickAtom);
  const requestInlineEdit = useRequestInlineEdit();
  const setSelectedParticipants = useSetAtom(selectedAtom);
  const selectedMessage = useAtomValue(selectedMessageAtom);
  const setSelectedMessage = useSetAtom(selectedMessageAtom);
  // A label edit that starts while the menu is open ends the menu.
  const textEditing = useTextEditing();
  // P2: the card stays mounted for its 120 ms exit animation.
  const presence = usePopoverPresence(
    useActiveSurface()?.kind === "messageMenu",
  );
  const themeClasses = Array.from(diagramElement?.classList ?? [])
    .filter((name) => name.startsWith("theme-"))
    .join(" ");
  // The open state is the diagram's interaction state (ADR 0002, P2). A
  // selected message with its menu closed is `idle` and blocks nothing.
  const isOpen = useAtomValue(interactionAtom).kind === "messageMenu";
  const enterMenu = useSetAtom(enterMenuAtom);
  const exitMenu = useSetAtom(exitMenuAtom);
  const closeMenu = () => exitMenu({ kind: "messageMenu" });
  const [existingStyles, setExistingStyles] = useState<string[]>([]);
  const [openSubmenu, setOpenSubmenu] = useState<Submenu | null>(null);
  const submenuTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The clicked message. Its line is read from the current code, so a
  // retyped message keeps its menu.
  const message = useRef({
    start: -1,
    type: "sync" as MessageArrowType,
    source: "",
    target: "",
    signature: "",
    label: [-1, -1] as [number, number],
  }).current;
  const lineHead = getLineHead(code, message.start);
  const lineTail = code.indexOf("\n", lineHead);
  const line = code.slice(lineHead, lineTail === -1 ? undefined : lineTail);
  const renameDisabled = message.label[0] < 0 || message.label[1] < 0;

  const { refs, floatingStyles } = useFloating({
    open: isOpen,
    onOpenChange: (open) => {
      if (!open) closeMenu();
    },
  });

  // The exact command used by the button is also its availability check.
  const retype = (targetType: MessageArrowType) =>
    retypeMessageInDsl({
      code,
      lineHead,
      line,
      currentType: message.type,
      targetType,
      source: message.source,
      target: message.target,
      signature: message.signature,
    });

  // Click-away and Escape belong to the interaction state (ADR 0002, P3).
  useEffect(() => {
    setOnMessageClick(({ type, statement, menuLabel }, element) => {
      // make sure this is triggered after the outsideclicking
      setTimeout(() => {
        // A quick double click can begin editing before this callback runs.
        if (store.get(textEditingAtom) || statement[0] === undefined) return;
        const data = element.closest(".interaction");
        Object.assign(message, {
          start: statement[0],
          type,
          source: data?.getAttribute("data-source") || "",
          target: data?.getAttribute("data-target") || "",
          signature: data?.getAttribute("data-signature") || "",
          label: [menuLabel[0] ?? -1, menuLabel[1] ?? -1],
        });
        setExistingStyles(
          parseStyleComment(getPrevLine(code, message.start)).styles,
        );
        const range = {
          start: message.label[0] >= 0 ? message.label[0] : message.start,
          end:
            message.label[1] >= 0
              ? message.label[1]
              : (statement[1] ?? message.start),
        };
        setSelectedParticipants([]);
        setSelectedMessage({ ...range, token: Date.now() });
        refs.setReference(element);
        enterMenu({ kind: "messageMenu", ...range });
      }, 0);
    });
  }, [
    code,
    enterMenu,
    message,
    refs,
    setOnMessageClick,
    setSelectedMessage,
    setSelectedParticipants,
    store,
  ]);

  useEffect(() => {
    if (!selectedMessage || textEditing) exitMenu({ kind: "messageMenu" });
  }, [exitMenu, selectedMessage, textEditing]);

  // Reset submenu when panel closes
  useEffect(() => {
    if (!isOpen) setOpenSubmenu(null);
  }, [isOpen]);

  const openSub = (menu: Submenu) => {
    clearTimeout(submenuTimer.current);
    submenuTimer.current = undefined;
    setOpenSubmenu(menu);
  };

  const toggleStyle = (style: string) => {
    closeMenu();
    if (message.start >= 0)
      commitCode(
        toggleMessageStyle({ code, messageStart: message.start, style }),
      );
  };

  const rename = () => {
    // Disabled for a message with no label: aria-disabled keeps the control
    // focusable and its title readable, so the click itself does nothing.
    if (renameDisabled) return;
    closeMenu();
    requestInlineEdit(...message.label);
  };

  const submenuItems = (kind: Submenu) =>
    SUBMENUS[kind].map((key) => {
      if (kind === "wrap") {
        const label = `Wrap in ${key} fragment`;
        return {
          key,
          label,
          title: label,
          enabled: true,
          run: () => {
            closeMenu();
            const next = wrapMessageInFragment({
              code,
              line,
              lineHead,
              type: key as (typeof SUBMENUS)["wrap"][number],
            });
            commitCode(next.code);
            setSelectedMessage(null);
            requestInlineEdit(...next.conditionPosition);
          },
        };
      }
      const type = key as MessageArrowType;
      const next = retype(type);
      const chosen = type === message.type;
      return {
        key,
        label: `Change to ${key} message type`,
        chosen,
        enabled: next !== null,
        title: chosen
          ? `Already ${key}`
          : next
            ? undefined
            : type === "sync"
              ? "Label must be a valid method name (no spaces) to switch to sync"
              : message.type === "creation"
                ? "Cannot convert creation messages"
                : `Cannot convert to ${key}`,
        run: () => {
          if (!next) return;
          commitCode(next.code);
          message.type = type;
          if (next.labelPosition) {
            const [start, end] = next.labelPosition;
            setSelectedMessage({ start, end, token: Date.now() });
            // The menu stays open on the re-typed message.
            enterMenu({ kind: "messageMenu", start, end });
          }
          setOpenSubmenu(null);
        },
      };
    });

  return (
    <FloatingPortal>
      <div
        id="style-panel"
        className="zenuml"
        data-interaction-surface="messageMenu"
        ref={refs.setFloating}
        style={{ ...floatingStyles, zIndex: 40 }}
      >
        {presence.mounted && (
          <div
            ref={presence.ref}
            className={cn(
              "flex items-center bg-white shadow-zu-md z-40 rounded-zu-panel p-1 gap-1",
              presence.className,
              themeClasses,
            )}
          >
            <div className="flex">
              {STYLES.map(({ name, content, style }) => {
                const on = existingStyles.includes(style);
                return (
                  <button
                    type="button"
                    key={name}
                    aria-label={name}
                    aria-pressed={on}
                    title={on ? `Remove ${name}` : `Apply ${name}`}
                    onClick={() => toggleStyle(style)}
                    className={cn(
                      pressable,
                      "w-6 mx-1 py-1 text-center cursor-pointer hover:bg-gray-200",
                      [style, { "bg-gray-100": on }],
                    )}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
            {divider}
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="message-rename"
                // A disabled control here is aria-disabled, stays focusable
                // and explains itself in its title.
                aria-disabled={renameDisabled ? "true" : undefined}
                className={cn(toolbarButton, {
                  "opacity-40 cursor-not-allowed": renameDisabled,
                })}
                title={
                  renameDisabled
                    ? "Cannot rename: message has no label"
                    : "Rename message label"
                }
                onClick={rename}
              >
                Rename
              </button>
            </div>
            {divider}
            {(["type", "wrap"] as const).map((kind) => {
              const active = openSubmenu === kind;
              return (
                <Fragment key={kind}>
                  {kind === "wrap" && divider}
                  <div
                    className="relative"
                    onPointerEnter={() => openSub(kind)}
                    onPointerLeave={() => {
                      submenuTimer.current = setTimeout(
                        () => setOpenSubmenu(null),
                        120,
                      );
                    }}
                  >
                    <button
                      type="button"
                      data-testid={`message-${kind}-menu`}
                      className={cn(toolbarButton, { "bg-gray-100": active })}
                      title={
                        kind === "type"
                          ? "Change message type"
                          : "Wrap in fragment"
                      }
                      aria-expanded={active}
                      aria-haspopup="true"
                      onClick={() => openSub(kind)}
                    >
                      {kind === "type" ? message.type : "Wrap"} ▾
                    </button>
                    {active && (
                      <div
                        className={cn(
                          "absolute left-0 top-full mt-1 bg-white shadow-zu-pop rounded-zu-lg border border-gray-200 p-1 flex flex-col gap-0.5 z-50",
                          kind === "type" ? "min-w-[90px]" : "min-w-[70px]",
                        )}
                      >
                        {submenuItems(kind).map(
                          ({ key, label, title, chosen, enabled, run }) => (
                            <button
                              type="button"
                              key={key}
                              data-testid={`message-${kind}-${key}`}
                              aria-label={label}
                              aria-pressed={chosen}
                              aria-disabled={!enabled ? "true" : undefined}
                              title={title}
                              onClick={enabled ? run : undefined}
                              className={cn(
                                pressable,
                                "px-2 py-1 text-[11px] uppercase tracking-wide text-left hover:bg-gray-100",
                                {
                                  "bg-gray-100 font-semibold": chosen,
                                  "opacity-40 cursor-not-allowed": !enabled,
                                  "cursor-pointer": enabled && !chosen,
                                },
                              )}
                            >
                              {key}
                            </button>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}
      </div>
    </FloatingPortal>
  );
};
