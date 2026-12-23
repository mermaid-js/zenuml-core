import {
  Fragment,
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
  /** `text` broken into the lines to show it on; editing shows it whole. */
  lines?: readonly string[];
  isEditable?: boolean;
  className?: string;
  onSave: (newText: string) => void;
  title?: string;
  autoEditToken?: number;
  selectAllOnEdit?: boolean;
  onEditingChange?: (editing: boolean) => void;
  ignoreEnterKeyupAfterStart?: boolean;
}

type Point = { x: number; y: number };

/** A caret at `point`, or the whole text of `target` when there is none. */
const placeCaret = (target: HTMLElement, point: Point | null) => {
  target.focus();
  const selection = window.getSelection();
  if (!selection) return;
  let range: Range | null | undefined;
  if (!point) {
    range = document.createRange();
    range.selectNodeContents(target);
  } else {
    range = document.caretRangeFromPoint?.(point.x, point.y);
    const pos =
      !range && (document as any).caretPositionFromPoint?.(point.x, point.y);
    if (pos) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
    }
    range?.collapse(true);
    // The text moves when a label shown on several lines starts editing.
    if (range && !target.contains(range.startContainer)) {
      range.selectNodeContents(target);
      range.collapse(false);
    }
  }
  if (!range) return;
  selection.removeAllRanges();
  selection.addRange(range);
};

export const EditableSpan = ({
  text,
  lines,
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
  const pendingFocusRef = useRef<Point | null>(null);
  const ignoreEnterKeyupRef = useRef(false);
  const consumedAutoEditTokenRef = useRef<number | undefined>(undefined);
  const editingRef = useRef(false);
  const unchangedTextRef = useRef("");
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;

  const changeEditing = (next: boolean) => {
    if (editingRef.current === next) return;
    editingRef.current = next;
    setEditing(next);
    onEditingChangeRef.current?.(next);
  };

  // What the browser shows is not `text`: it collapses spaces, and `text` can
  // start with one. Only the shown text tells whether the user changed it.
  const readShownText = () =>
    (spanRef.current?.innerText ?? "").replace(/\s+/g, " ").trim();
  useLayoutEffect(() => {
    if (editing) unchangedTextRef.current = readShownText();
  }, [editing, text]);

  // Focus synchronously after the DOM has contentEditable=true, so no
  // keystroke (a fast typist, or a test typing as soon as it sees the
  // attribute) races the focus.
  useLayoutEffect(() => {
    if (editing && spanRef.current)
      placeCaret(spanRef.current, pendingFocusRef.current);
  }, [editing]);

  const startEditing = (original: string, point: Point | null) => {
    originalTextRef.current = original;
    cancelRef.current = false;
    pendingFocusRef.current = point;
    changeEditing(true);
  };

  const activate = (event: MouseEvent | KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (ignoreEnterKeyupAfterStart && "key" in event && event.key === "Enter")
      ignoreEnterKeyupRef.current = true;
    startEditing(
      lines ? text : ((event.target as HTMLElement | null)?.innerText ?? ""),
      !selectAllOnEdit && "clientX" in event
        ? { x: event.clientX, y: event.clientY }
        : null,
    );
  };

  const finishEditing = (restore?: HTMLElement | null) => {
    // Ending via keyup or Escape can synchronously cause a blur in the old DOM.
    cancelRef.current = true;
    if (restore) restore.innerText = originalTextRef.current;
    changeEditing(false);
    setIsHovered(false);
    if (restore !== undefined) return;
    const span = spanRef.current;
    if (readShownText() !== unchangedTextRef.current) {
      onSave(span?.innerText?.trim() ?? "");
    } else if (span && span.textContent !== text) {
      // Drop what typing and deleting left behind, such as extra spaces.
      span.textContent = text;
    }
  };

  const handleKeydown = (e: KeyboardEvent) => {
    if (!isEditable) return;
    if (!editing) {
      if (e.key === "Enter" || e.key === " ") activate(e);
      return;
    }
    // While editing, keys must not reach a parent button (e.g. MessageView):
    // space would click it instead of being typed.
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Enter") e.preventDefault();
    if (e.key === "Escape") finishEditing(e.target as HTMLElement | null);
  };

  const handleKeyup = (e: KeyboardEvent) => {
    if (!isEditable) return;
    if (e.key === "Enter" && ignoreEnterKeyupRef.current) {
      ignoreEnterKeyupRef.current = false;
      return;
    }
    if (editing && (e.key === "Enter" || e.key === "Tab")) finishEditing();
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
    startEditing(lines ? text : (spanRef.current?.innerText ?? text), null);
  }, [autoEditToken, isEditable, text, lines]);

  useEffect(() => {
    if (!isEditable && editingRef.current) changeEditing(false);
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
      className={[
        className,
        "editable-span-base",
        editing
          ? "editable-span-editing"
          : isHovered
            ? "editable-span-hover"
            : isEditable && "cursor-pointer",
      ]
        .filter(Boolean)
        .join(" ")}
      contentEditable={editing && isEditable}
      suppressContentEditableWarning={true}
      tabIndex={isEditable && !editing ? 0 : undefined}
      role={isEditable && !editing ? "button" : undefined}
      onClick={(e) => {
        if (editing) e.stopPropagation();
        else if (isEditable) activate(e);
      }}
      onMouseEnter={() => {
        if (!editing && isEditable) setIsHovered(true);
      }}
      onMouseLeave={() => setIsHovered(false)}
      onBlur={() => {
        if (editing && !cancelRef.current) finishEditing();
      }}
      onKeyUp={handleKeyup}
      onKeyDown={handleKeydown}
    >
      {editing || !lines
        ? text
        : lines.map((line, i) =>
            i ? (
              <Fragment key={i}>
                <br />
                <span className="editable-span-line">{line}</span>
              </Fragment>
            ) : (
              line
            ),
          )}
    </span>
  );
};
