import type { SourceSpan } from "@/utils/messageEdit";
import { modeAtom } from "@/store/Store";
import { cn } from "@/utils/cn";
import { useAtomValue } from "jotai";
import { RenderMode } from "@/store/Store";
import {
  EditableLabelField,
  useReselectSavedMessage,
} from "./EditableLabelField";

export interface CreationMessageLabelProps {
  labelText: string;
  labelPosition: SourceSpan;
  normalizeText?: (text: string) => string;
  className?: string;
}

export const CreationMessageLabel = ({
  labelText,
  labelPosition,
  normalizeText,
  className,
}: CreationMessageLabelProps) => {
  const mode = useAtomValue(modeAtom);
  const reselect = useReselectSavedMessage();
  const isEditable = mode !== RenderMode.Static;

  // In static/readonly mode, render plain text with default "create" if empty
  if (!isEditable) {
    return <>{`«${labelText || "create"}»`}</>;
  }

  if (!labelText) {
    return <>{`«create»`}</>;
  }

  // In editable mode, render with EditableLabelField
  return (
    <>
      <span>«</span>
      <EditableLabelField
        text={labelText}
        position={labelPosition}
        normalizeText={normalizeText}
        afterSave={reselect}
        className={cn("right", className)}
      />
      <span>»</span>
    </>
  );
};
