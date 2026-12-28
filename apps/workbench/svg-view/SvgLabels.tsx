import { type KeyboardEvent } from "react";
import { useAtomValue } from "jotai";
import { modeAtom, RenderMode } from "@/store/Store";
import {
  EditableLabelField,
  useReselectSavedMessage,
} from "@/components/DiagramFrame/SeqDiagram/MessageLayer/EditableLabelField";
import { useMessageSelection } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Message/useMessageSelection";
import { MessageReorderHandle } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/Block/Statement/Message/MessageReorderHandle";
import { cn } from "@/utils/cn";
import {
  asyncMessageNormalizer,
  syncMessageNormalizer,
} from "@/utils/messageNormalizers";
import { useHideWhileEditing, within, type Box } from "./anchors";
import type { Label } from "./labels";

export function LabelOverlay({ label, parent }: { label: Label; parent: Box }) {
  const reselect = useReselectSavedMessage();
  // Message.tsx and SelfInvocation.tsx pass these.
  const selection = useMessageSelection(
    label.edit,
    true,
    label.self
      ? label.edit.inlineLabel[0] !== -1
      : label.edit.inlineLabel.every((value) => value != null),
    label.self,
  );
  const self = label.self ? " self" : "";
  const stylable = useAtomValue(modeAtom) !== RenderMode.Static;
  const field = useHideWhileEditing<HTMLDivElement>(label.drawn);
  return (
    <div
      data-source={label.source}
      data-target={label.dest}
      data-signature={label.text}
      className={`interaction ${label.kind}${self} svg-message-overlay`}
      style={within(label.messageBox, parent)}
    >
      <div
        ref={selection.ref}
        className={cn(
          "message",
          label.self && "self-invocation",
          !selection.reorderEnabled && "message-reorder-disabled",
        )}
        data-selected={selection.isSelected}
        // MessageView.tsx: a message is a button; a self-call is not.
        {...(!label.self && {
          tabIndex: 0,
          role: "button",
          "data-cap": "select",
          onKeyDown: (event: KeyboardEvent) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              selection.onClick();
            }
          },
          title: stylable
            ? `Click label to edit · click arrow to select${selection.reorderEnabled ? " · drag handle to reorder" : ""}`
            : undefined,
        })}
      >
        {selection.reorderEnabled && <MessageReorderHandle />}
        <button
          className="svg-arrow-hit"
          data-cap="select"
          aria-label={`Select message ${label.text}`}
          onClick={selection.onClick}
        />
        {label.labelBox && (
          <div
            className={cn("svg-label-overlay", label.lines && "wrapped-label")}
            data-cap="textEdit"
            ref={field}
            style={{
              left: label.labelBox.left - label.messageBox.left - 4,
              top:
                label.labelBox.top -
                label.messageBox.top +
                (label.lines ? 0 : (label.labelBox.height - 15) / 2),
              width: label.lines ? label.labelBox.width + 12 : undefined,
              ...label.font,
            }}
          >
            <EditableLabelField
              text={label.text}
              lines={label.lines}
              position={label.edit.inlineLabel}
              normalizeText={
                label.kind === "async"
                  ? asyncMessageNormalizer
                  : syncMessageNormalizer
              }
              afterSave={reselect}
            />
          </div>
        )}
      </div>
    </div>
  );
}
