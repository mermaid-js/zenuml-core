import { codeAtom, modeAtom, RenderMode } from "@/store/Store";
import { useAtomValue } from "jotai";
import { useCommitCode } from "@/store/useCommitCode";
import { Position } from "@/parser/Participants";
import { specialCharRegex } from "@/utils/messageNormalizers";
import { applyDslEdits } from "@/utils/dslEdits";
import { EditableSpan } from "@/components/common/EditableSpan";
import { useTextEditingGuard } from "@/components/common/EditableSpan/useTextEditingGuard";

const UneditableText = ["Missing Constructor", "ZenUML"];

export const ParticipantLabel = (props: {
  labelText: string;
  labelPositions?: Array<[number, number]>;
  assignee?: string;
  assigneePositions?: Array<[number, number]>;
  onNameEditingChange?: (editing: boolean) => void;
}) => {
  const mode = useAtomValue(modeAtom);
  const updateTextEditing = useTextEditingGuard();
  const code = useAtomValue(codeAtom);
  const commitCode = useCommitCode();
  const participantIsEditable =
    mode === RenderMode.Dynamic &&
    UneditableText.indexOf(props.labelText) === -1;
  const assigneeIsEditable = mode === RenderMode.Dynamic;
  const displayText = props.assignee
    ? `${props.assignee}:${props.labelText}`
    : props.labelText;

  const normalizeEditableText = (text: string) => {
    let processedText = text;

    if (processedText.includes(" ")) {
      processedText = processedText.replace(/\s+/g, " ");
    }

    if (specialCharRegex.test(processedText)) {
      processedText = processedText.replace(/"/g, "");
      processedText = `"${processedText}"`;
      specialCharRegex.lastIndex = 0;
    }

    return processedText;
  };

  const replaceCodeAtPositions = (
    replacements: Array<{ positions: Array<Position>; text: string }>,
  ) => {
    const edits = replacements.flatMap(({ positions, text }) => {
      const normalized = normalizeEditableText(text);
      return positions.map((position) => ({ position, text: normalized }));
    });
    if (edits.length) {
      commitCode(applyDslEdits(code, edits), {
        action: "participant_renamed",
        label: "inline",
      });
    }
  };

  const saveLabel = (newText: string) => {
    if (newText === "" || newText === displayText) return;
    if (!props.assignee) {
      replaceCodeAtPositions([
        { positions: props.labelPositions ?? [], text: newText },
      ]);
      return;
    }

    let nextAssignee = props.assignee ?? "";
    let nextLabel = newText;
    const separatorIndex = newText.indexOf(":");

    if (separatorIndex >= 0) {
      const parsedAssignee = newText.slice(0, separatorIndex).trim();
      const parsedLabel = newText.slice(separatorIndex + 1).trim();

      if (parsedAssignee) {
        nextAssignee = parsedAssignee;
      }
      if (parsedLabel) {
        nextLabel = parsedLabel;
      } else {
        nextLabel = props.labelText;
      }
    }

    // Rewrite only the part that changed: writing the other one back would
    // still normalize its source, for example drop its quotes.
    replaceCodeAtPositions([
      ...(nextAssignee === props.assignee
        ? []
        : [{ positions: props.assigneePositions ?? [], text: nextAssignee }]),
      ...(nextLabel === props.labelText
        ? []
        : [{ positions: props.labelPositions ?? [], text: nextLabel }]),
    ]);
  };

  return (
    <div className="flex items-center justify-center">
      <EditableSpan
        text={displayText}
        isEditable={props.assignee ? assigneeIsEditable : participantIsEditable}
        className="name leading-4 right px-1 participant-name"
        onEditingChange={(editing) => {
          updateTextEditing(editing);
          props.onNameEditingChange?.(editing);
        }}
        ignoreEnterKeyupAfterStart
        onSave={saveLabel}
        title="Click to rename"
      />
    </div>
  );
};
