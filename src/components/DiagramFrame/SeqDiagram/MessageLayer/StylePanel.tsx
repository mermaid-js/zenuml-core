import { useCommitCode } from "@/store/useCommitCode";
import { cn } from "@/utils";
import { usePopoverPresence } from "@/components/common/usePopoverPresence";
import { getLineHead, getPrevLine } from "@/utils/StringUtil";
import {
  canTransformMessageType,
  type MessageArrowType,
  retypeMessageInDsl,
} from "@/utils/messageTypeTransform";
import {
  type WrapFragmentType,
  wrapMessageInFragment,
} from "@/utils/messageWrapTransform";
import {
  parseStyleComment,
  toggleMessageStyle,
} from "@/utils/messageStyleToggle";
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import {
  codeAtom,
  diagramElementAtom,
  onMessageClickAtom,
  pendingEditableRangeAtom,
  selectedAtom,
  selectedMessageAtom,
  textEditingAtom,
} from "@/store/Store";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  enterMenuAtom,
  exitMenuAtom,
  interactionAtom,
} from "@/store/interaction/interactionAtom";
import { useActiveSurface, useTextEditing } from "@/store/interaction/useCan";
import { FloatingPortal, useFloating } from "@floating-ui/react";

const btns = [
  {
    name: "bold",
    content: "B",
    class: "font-bold",
  },
  {
    name: "italic",
    content: "I",
    class: "italic",
  },
  {
    name: "underline",
    content: "U",
    class: "underline",
  },
  {
    name: "strikethrough",
    content: "S",
    class: "line-through",
  },
];

const wrapTypes: WrapFragmentType[] = ["alt", "loop", "opt", "par"];

type Submenu = "type" | "wrap";
const toolbarButton =
  "zu-press px-2 py-1 rounded-zu-md text-[11px] uppercase tracking-wide text-black text-center cursor-pointer hover:bg-gray-200 focus-visible:outline-none focus-visible:shadow-zu-focus";

function MessageSubmenu({
  kind,
  active,
  open,
  close,
  title,
  label,
  children,
}: {
  kind: Submenu;
  active: boolean;
  open: (menu: Submenu) => void;
  close: () => void;
  title: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      className="relative"
      onPointerEnter={() => open(kind)}
      onPointerLeave={close}
    >
      <button
        type="button"
        data-testid={`message-${kind}-menu`}
        className={cn(toolbarButton, { "bg-gray-100": active })}
        title={title}
        aria-expanded={active}
        aria-haspopup="true"
        onClick={() => open(kind)}
      >
        {label} ▾
      </button>
      {active && (
        <div
          className={cn(
            "absolute left-0 top-full mt-1 bg-white shadow-zu-pop rounded-zu-lg border border-gray-200 p-1 flex flex-col gap-0.5 z-50",
            kind === "type" ? "min-w-[90px]" : "min-w-[70px]",
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export const StylePanel = () => {
  const store = useStore();
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();
  const diagramElement = useAtomValue(diagramElementAtom);
  const setOnMessageClick = useSetAtom(onMessageClickAtom);
  const setPendingEditableRange = useSetAtom(pendingEditableRangeAtom);
  const setSelectedParticipants = useSetAtom(selectedAtom);
  const [selectedMessage, setSelectedMessage] = useAtom(selectedMessageAtom);
  // A label edit that starts while the menu is open ends the menu.
  const textEditing = useTextEditing();
  // The menu's buttons show while `messageMenu` is the active surface.
  const surfaceShown = useActiveSurface()?.kind === "messageMenu";
  // P2: the card stays mounted for its 120 ms exit animation.
  const presence = usePopoverPresence(surfaceShown);
  const themeClasses = Array.from(diagramElement?.classList ?? [])
    .filter((name) => name.startsWith("theme-"))
    .join(" ");
  // The open state is the diagram's interaction state (ADR 0002, P2): the
  // menu is open while the interaction is `messageMenu`. A selected message
  // with its menu closed is `idle` and blocks nothing.
  const isOpen = useAtomValue(interactionAtom).kind === "messageMenu";
  const enterMenu = useSetAtom(enterMenuAtom);
  const exitMenu = useSetAtom(exitMenuAtom);
  const closeMenu = useCallback(
    () => exitMenu({ kind: "messageMenu" }),
    [exitMenu],
  );
  const [existingStyles, setExistingStyles] = useState<string[]>([]);
  const [hasMessageContext, setHasMessageContext] = useState(false);

  const updateCode = (newCode: string) => {
    commitCode(newCode);
  };

  const messageData = useRef({
    start: 0,
    lineHead: 0,
    line: "",
    currentType: "sync" as MessageArrowType,
    source: "",
    target: "",
    signature: "",
    labelStart: -1,
    labelEnd: -1,
  });

  const { refs, floatingStyles } = useFloating({
    open: isOpen,
    onOpenChange: (open) => {
      if (!open) closeMenu();
    },
  });

  const handleClick = (style: string) => {
    closeMenu();
    if (!hasMessageContext) return;
    updateCode(
      toggleMessageStyle({
        code,
        messageStart: messageData.current.start,
        style,
      }),
    );
  };

  // The argument shared by the type menu's disabled state and the click.
  const typeInput = (targetType: MessageArrowType) => {
    const { line, currentType, source, target, signature } =
      messageData.current;
    return { line, currentType, targetType, source, target, signature };
  };

  const handleTypeClick = (targetType: MessageArrowType) => {
    const message = messageData.current;
    const next = retypeMessageInDsl({
      ...typeInput(targetType),
      code,
      lineHead: message.lineHead,
    });
    if (!next) return;
    updateCode(next.code);
    message.currentType = targetType;
    message.line = next.line;
    if (next.labelPosition) {
      const [start, end] = next.labelPosition;
      setSelectedMessage({ start, end, token: Date.now() });
      // The menu stays open on the re-typed message.
      enterMenu({ kind: "messageMenu", start, end });
    }
  };

  const handleRenameClick = () => {
    const message = messageData.current;
    // Disabled for a message with no label: aria-disabled keeps the control
    // focusable and its title readable, so the click itself does nothing.
    if (message.labelStart < 0 || message.labelEnd < 0) {
      return;
    }
    closeMenu();
    setPendingEditableRange({
      start: message.labelStart,
      end: message.labelEnd,
      token: Date.now(),
    });
  };

  const handleWrapClick = (type: WrapFragmentType) => {
    closeMenu();
    const message = messageData.current;
    const next = wrapMessageInFragment({
      code,
      line: message.line,
      lineHead: message.lineHead,
      type,
    });
    updateCode(next.code);
    setSelectedMessage(null);
    setPendingEditableRange({
      start: next.conditionPosition[0],
      end: next.conditionPosition[1],
      token: Date.now(),
    });
  };

  // Click-away and Escape belong to the interaction state (ADR 0002, P3):
  // `InteractionController` closes this menu and clears the message
  // selection, keeping it when the press lands on the selected message.

  useEffect(() => {
    setOnMessageClick((context: any, element: HTMLElement) => {
      // make sure this is triggered after the outsideclicking
      setTimeout(() => {
        // A quick double click can begin editing before this callback runs.
        if (store.get(textEditingAtom)) return;
        const message = messageData.current;
        message.start = context.start.start;
        message.lineHead = getLineHead(code, message.start);
        const lineTail = code.indexOf("\n", message.lineHead);
        message.line =
          lineTail === -1
            ? code.slice(message.lineHead)
            : code.slice(message.lineHead, lineTail);
        setExistingStyles(
          parseStyleComment(getPrevLine(code, message.start)).styles,
        );
        const interactionElement = element.closest(".interaction");
        const classList = interactionElement?.classList;
        message.currentType = classList?.contains("creation")
          ? "creation"
          : classList?.contains("return")
            ? "return"
            : classList?.contains("async")
              ? "async"
              : "sync";
        message.source = interactionElement?.getAttribute("data-source") || "";
        message.target = interactionElement?.getAttribute("data-target") || "";
        message.signature =
          interactionElement?.getAttribute("data-signature") || "";
        const editable = {
          creation: () => context?.creationBody?.()?.parameters?.(),
          async: () => context?.content?.(),
          return: () => context,
          sync: () => context?.messageBody?.()?.func?.()?.signature?.()?.[0],
        }[message.currentType]();
        message.labelStart = editable?.start?.start ?? -1;
        message.labelEnd = editable?.stop?.stop ?? -1;
        const range = {
          start: message.labelStart >= 0 ? message.labelStart : message.start,
          end:
            message.labelEnd >= 0
              ? message.labelEnd
              : (context?.stop?.stop ?? message.start),
        };
        setSelectedParticipants([]);
        setSelectedMessage({ ...range, token: Date.now() });
        refs.setReference(element);
        setHasMessageContext(Boolean(context));
        enterMenu({ kind: "messageMenu", ...range });
      }, 0);
    });
  }, [
    code,
    enterMenu,
    refs,
    setOnMessageClick,
    setSelectedMessage,
    setSelectedParticipants,
    store,
  ]);

  useEffect(() => {
    if (!selectedMessage) {
      closeMenu();
    }
  }, [closeMenu, selectedMessage]);

  useEffect(() => {
    if (textEditing) closeMenu();
  }, [closeMenu, textEditing]);

  const [openSubmenu, setOpenSubmenu] = useState<Submenu | null>(null);
  const submenuTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openSub = useCallback((menu: Submenu) => {
    if (submenuTimer.current) {
      clearTimeout(submenuTimer.current);
      submenuTimer.current = null;
    }
    setOpenSubmenu(menu);
  }, []);

  const closeSub = useCallback(() => {
    submenuTimer.current = setTimeout(() => setOpenSubmenu(null), 120);
  }, []);

  // Reset submenu when panel closes
  useEffect(() => {
    if (!isOpen) setOpenSubmenu(null);
  }, [isOpen]);

  const renameDisabled =
    messageData.current.labelStart < 0 || messageData.current.labelEnd < 0;

  const menuOptions = (mode: Submenu) => {
    const types = ["sync", "async", "return", "creation"] as const;
    return (mode === "type" ? types : wrapTypes).map((key) => {
      const type = key as MessageArrowType;
      const wrap = mode === "wrap";
      const enabled = wrap || canTransformMessageType(typeInput(type));
      const chosen = !wrap && type === messageData.current.currentType;
      const label = wrap
        ? `Wrap in ${key} fragment`
        : `Change to ${key} message type`;
      const why =
        type === "sync"
          ? "Label must be a valid method name (no spaces) to switch to sync"
          : messageData.current.currentType === "creation"
            ? "Cannot convert creation messages"
            : `Cannot convert to ${key}`;
      return {
        key,
        label,
        enabled,
        chosen: wrap ? undefined : chosen,
        title: wrap
          ? label
          : chosen
            ? `Already ${key}`
            : enabled
              ? undefined
              : why,
      };
    });
  };
  const invoke = (mode: Submenu, key: string) => {
    if (mode === "wrap") handleWrapClick(key as WrapFragmentType);
    else {
      handleTypeClick(key as MessageArrowType);
      setOpenSubmenu(null);
    }
  };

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
              {btns.map((btn) => (
                <button
                  type="button"
                  key={btn.name}
                  aria-label={btn.name}
                  aria-pressed={existingStyles.includes(btn.class)}
                  title={
                    existingStyles.includes(btn.class)
                      ? `Remove ${btn.name}`
                      : `Apply ${btn.name}`
                  }
                  onClick={() => handleClick(btn.class)}
                  className={cn(
                    "zu-press w-6 mx-1 py-1 rounded-zu-md text-black text-center cursor-pointer hover:bg-gray-200 focus-visible:outline-none focus-visible:shadow-zu-focus",
                    [
                      btn.class,
                      { "bg-gray-100": existingStyles.includes(btn.class) },
                    ],
                  )}
                >
                  {btn.content}
                </button>
              ))}
            </div>
            <div className="w-px self-stretch bg-gray-200" />
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="message-rename"
                // Not borrowed from Claude (assessment P4): dimming a row while
                // keeping its inner controls readable. A disabled control here
                // is aria-disabled, stays focusable and explains itself in its
                // title.
                aria-disabled={renameDisabled ? "true" : undefined}
                className={cn(toolbarButton, {
                  "opacity-40 cursor-not-allowed": renameDisabled,
                })}
                title={
                  renameDisabled
                    ? "Cannot rename: message has no label"
                    : "Rename message label"
                }
                onClick={handleRenameClick}
              >
                Rename
              </button>
            </div>
            <div className="w-px self-stretch bg-gray-200" />
            {(["type", "wrap"] as const).map((kind) => (
              <Fragment key={kind}>
                {kind === "wrap" && (
                  <div className="w-px self-stretch bg-gray-200" />
                )}
                <MessageSubmenu
                  kind={kind}
                  title={
                    kind === "type" ? "Change message type" : "Wrap in fragment"
                  }
                  label={
                    kind === "type" ? messageData.current.currentType : "Wrap"
                  }
                  active={openSubmenu === kind}
                  open={openSub}
                  close={closeSub}
                >
                  {openSubmenu === kind &&
                    menuOptions(kind).map(
                      ({ key, label, title, chosen, enabled }) => (
                        <button
                          type="button"
                          key={key}
                          data-testid={`message-${kind}-${key}`}
                          aria-label={label}
                          aria-pressed={chosen}
                          aria-disabled={!enabled ? "true" : undefined}
                          title={title}
                          onClick={() => enabled && invoke(kind, key)}
                          className={cn(
                            "zu-press px-2 py-1 rounded-zu-md text-[11px] uppercase tracking-wide text-black text-left hover:bg-gray-100 focus-visible:outline-none focus-visible:shadow-zu-focus",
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
                </MessageSubmenu>
              </Fragment>
            ))}
          </div>
        )}
      </div>
    </FloatingPortal>
  );
};
