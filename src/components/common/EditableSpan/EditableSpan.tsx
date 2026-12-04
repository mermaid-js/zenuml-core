import {
  KeyboardEvent,
  MouseEvent,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
} from "react";
import "./EditableSpan.css";

export interface EditableSpanProps {
  text: string;
  isEditable?: boolean;
  className?: string;
  onSave: (newText: string) => void;
  title?: string;
  autoEditToken?: number;
  selectAllOnEdit?: boolean;
  onEditingChange?: (editing: boolean) => void;
  ignoreEnterKeyupAfterStart?: boolean;
}

export const EditableSpan = ({
  text,
  isEditable = true,
  className = "",
  onSave,
  title = "Click to edit",
  autoEditToken,
  selectAllOnEdit = false,
  onEditingChange,
  ignoreEnterKeyupAfterStart = false,
}: EditableSpanProps) => {
  const [editing, setEditing] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const originalTextRef = useRef("");
  const spanRef = useRef<HTMLSpanElement>(null);
  const cancelRef = useRef(false);
  const pendingFocusRef = useRef<{ x: number; y: number } | null>(null);
  const ignoreEnterKeyupRef = useRef(false);
  const consumedAutoEditTokenRef = useRef<number | undefined>(undefined);
  const editingRef = useRef(false);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;

  const changeEditing = (next: boolean) => {
    if (editingRef.current === next) return;
    editingRef.current = next;
    setEditing(next);
    onEditingChangeRef.current?.(next);
  };

  const applyFocus = (clickPoint: { x: number; y: number } | null) => {
    const target = spanRef.current;
    if (!target) return;

    target.focus();

    const selection = window.getSelection();
    if (!selection) return;

    if (!clickPoint) {
      const range = document.createRange();
      range.selectNodeContents(target);
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }

    let range = document.caretRangeFromPoint?.(clickPoint.x, clickPoint.y);

    if (!range && (document as any).caretPositionFromPoint) {
      const pos = (document as any).caretPositionFromPoint(
        clickPoint.x,
        clickPoint.y,
      );
      if (pos) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
      }
    }

    if (range) {
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  };

  // Focus the span synchronously after the DOM is updated with
  // contentEditable=true. Doing this in a layout effect (rather than a
  // setTimeout) guarantees focus is established before any keystrokes can
  // race against it — both for fast typists and for Playwright tests that
  // start typing as soon as they observe contentEditable="true".
  useLayoutEffect(() => {
    if (!editing) return;
    applyFocus(pendingFocusRef.current);
  }, [editing]);

  const startEditing = (
    original: string,
    point: { x: number; y: number } | null,
  ) => {
    originalTextRef.current = original;
    cancelRef.current = false;
    pendingFocusRef.current = point;
    changeEditing(true);
  };

  const activate = (event: MouseEvent | KeyboardEvent) => {
    if (!isEditable) return;
    event.preventDefault();
    event.stopPropagation();
    if (ignoreEnterKeyupAfterStart && "key" in event && event.key === "Enter")
      ignoreEnterKeyupRef.current = true;
    startEditing(
      (event.target as HTMLElement | null)?.innerText ?? "",
      !selectAllOnEdit && "clientX" in event
        ? { x: event.clientX, y: event.clientY }
        : null,
    );
  };

  const handleClick = (e: MouseEvent) => {
    if (editing) {
      e.stopPropagation();
      return;
    }
    if (!isEditable) return;
    activate(e);
  };

  const handleMouseEnter = () => {
    if (!editing && isEditable) {
      setIsHovered(true);
    }
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
  };

  const finishEditing = (restore?: HTMLElement | null) => {
    // Ending via keyup or Escape can synchronously cause a blur in the old DOM.
    cancelRef.current = true;
    if (restore) restore.innerText = originalTextRef.current;
    changeEditing(false);
    setIsHovered(false);
    if (restore === undefined) onSave(spanRef.current?.innerText?.trim() ?? "");
  };

  const handleBlur = () => {
    if (editing && !cancelRef.current) finishEditing();
  };

  const handleKeydown = (e: KeyboardEvent) => {
    if (!isEditable) return;
    if (!editing) {
      if (e.key === "Enter" || e.key === " ") {
        activate(e);
      }
      return;
    }

    // Prevent key events from bubbling to parent button elements (e.g. MessageView)
    // while the span is in edit mode. Without this, space would trigger the outer
    // button's click handler instead of being inserted into the editable text.
    e.stopPropagation();

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finishEditing(e.target as HTMLElement | null);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleKeyup = (e: KeyboardEvent) => {
    if (!isEditable) return;
    if (e.key === "Enter" && ignoreEnterKeyupRef.current) {
      ignoreEnterKeyupRef.current = false;
      return;
    }
    if (!editing) return;

    if (e.key === "Enter" || e.key === "Tab") {
      finishEditing();
    }
  };

  const getEditableClasses = () => {
    const classes = [className, "editable-span-base"];

    if (editing) {
      classes.push("editable-span-editing");
    } else if (isHovered) {
      classes.push("editable-span-hover");
    } else if (isEditable) {
      classes.push("cursor-pointer");
    }

    return classes.filter(Boolean).join(" ");
  };

  useEffect(() => {
    if (
      !autoEditToken ||
      !isEditable ||
      consumedAutoEditTokenRef.current === autoEditToken
    ) {
      return;
    }
    consumedAutoEditTokenRef.current = autoEditToken;
    startEditing(spanRef.current?.innerText ?? text, null);
  }, [autoEditToken, isEditable, text]);

  useEffect(() => {
    if (!isEditable && editingRef.current) {
      changeEditing(false);
    }
  }, [isEditable]);

  useEffect(() => {
    if (editingRef.current) onEditingChangeRef.current?.(true);
    return () => {
      if (editingRef.current) onEditingChangeRef.current?.(false);
    };
  }, []);

  return (
    <span
      ref={spanRef}
      title={isEditable ? title : undefined}
      className={getEditableClasses()}
      contentEditable={editing && isEditable}
      suppressContentEditableWarning={true}
      tabIndex={isEditable && !editing ? 0 : undefined}
      role={isEditable && !editing ? "button" : undefined}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onBlur={handleBlur}
      onKeyUp={handleKeyup}
      onKeyDown={handleKeydown}
    >
      {text}
    </span>
  );
};
