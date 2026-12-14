import type { MessageEdit } from "@/utils/messageEdit";
import { modeAtom, RenderMode } from "@/store/Store";
import { CSSProperties, ReactNode } from "react";
import { useAtomValue } from "jotai";
import { useMessageSelection } from "./useMessageSelection";
import { MessageView } from "./MessageView";
import { cn } from "@/utils.ts";
import { MessageReorderHandle } from "./MessageReorderHandle";

export const Message = (props: {
  edit: MessageEdit;
  rtl?: string | boolean;
  type?: string;
  textStyle?: CSSProperties;
  className?: string;
  style?: CSSProperties;
  number?: string;
  allowReorder?: boolean;
  children: ReactNode;
}) => {
  const {
    edit,
    rtl,
    type = "",
    textStyle,
    className,
    style,
    number,
    allowReorder = true,
    children,
  } = props;
  const stylable = useAtomValue(modeAtom) !== RenderMode.Static;
  const { ref, onClick, isSelected, reorderEnabled } = useMessageSelection(
    edit,
    allowReorder,
  );

  return (
    <MessageView
      type={type}
      textStyle={textStyle}
      className={cn(
        {
          "cursor-pointer": stylable,
          "message-reorder-disabled": !reorderEnabled,
        },
        className,
      )}
      style={style}
      number={number}
      rtl={rtl}
      onClick={onClick}
      messageRef={ref}
      data-selected={isSelected ? "true" : "false"}
      reorderHandle={reorderEnabled ? <MessageReorderHandle /> : undefined}
      title={
        !stylable
          ? undefined
          : `Click label to edit · click arrow to select${reorderEnabled ? " · drag handle to reorder" : ""}`
      }
      children={children}
    />
  );
};
