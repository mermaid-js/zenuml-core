import {
  ARROW_HEAD_WIDTH,
  MARGIN,
  MAX_SELF_CALL_GAP,
  MIN_PARTICIPANT_WIDTH,
  OCCURRENCE_WIDTH,
  OCCURRENCE_BAR_SIDE_WIDTH,
  PARTICIPANT_ICON_WIDTH,
  SELF_CALL_LABEL_INSET,
} from "./Constants";
import { groupScenes } from "@/parser/groupScene";
import {
  measureSelfCallLabelWidth,
  measureTextWithFont,
} from "./WidthProviderFunc";
import { wrapSelfCallLabel } from "./wrapSelfCallLabel";
import { resolveEmojiInText } from "@/emoji/resolveEmoji";
import { layoutOf } from "@/svg/walkStatements";
import { TextType } from "./Coordinate";
import type { WidthFunc } from "./Coordinate";
import { _STARTER_, OrderedParticipants } from "@/parser/OrderedParticipants";
import { MISSING_CONSTRUCTOR } from "@/parser/semantics";
import {
  participantDisplayName,
  participantHasIcon,
  type IParticipantModel,
} from "@/parser/IParticipantModel";
import { find_optimal } from "./david/DavidEisenstat";
import {
  AllMessages,
  OwnableMessageType,
  type OwnableMessage,
} from "@/parser/ToCollector";

/** Space between a self-call's label and the next lifeline. */
const LABEL_CLEARANCE = 8;
/** Deep nesting never squeezes a wrapped label below this width. */
const MIN_WRAPPED_LABEL = 60;

export class Coordinates {
  /**
   * The lines of each self-call label that had to wrap, by statement key.
   * Labels on one line are not listed.
   */
  readonly selfCallLines = new Map<string, readonly string[]>();
  private m: Array<Array<number>> = [];
  private readonly widthProvider: WidthFunc;
  private readonly participantModels: IParticipantModel[];
  private readonly ownableMessages: OwnableMessage[];
  private readonly participantModelsByName = new Map<
    string,
    IParticipantModel
  >();
  private readonly participantIndexByName = new Map<string, number>();
  private readonly groupSlotWidths = new Map<string, number>();
  private readonly participantWidthCache = new Map<string, number>();
  // Solved positions for all participants; the solver runs once per instance.
  private positionsCache: number[] | null = null;

  constructor(ctx: any, widthProvider: WidthFunc) {
    this.participantModels = OrderedParticipants(ctx);
    this.ownableMessages = AllMessages(ctx);
    this.participantModels.forEach((p, i) => {
      this.participantModelsByName.set(p.name, p);
      this.participantIndexByName.set(p.name, i);
    });

    this.widthProvider = widthProvider;
    const groups = groupScenes(ctx?.head?.());
    for (const { name, members } of groups) {
      if (name && members.length === 1)
        this.groupSlotWidths.set(
          members[0].name,
          measureTextWithFont(name, "13px") + MARGIN,
        );
    }
    this.walkThrough();
    for (const { name, members } of groups) {
      if (!name || members.length < 2) continue;
      const indices = members.flatMap(({ name }) => {
        const index = this.participantIndexByName.get(name);
        return index === undefined ? [] : [index];
      });
      if (indices.length < 2) continue;
      const left = Math.min(...indices);
      const right = Math.max(...indices);
      const minimum = measureTextWithFont(name, "13px") + 8;
      this.m[left][right] = Math.max(
        this.m[left][right],
        minimum -
          this.half(this.participantModels[left].name) -
          this.half(this.participantModels[right].name) +
          MARGIN,
      );
    }
    if (ctx?.block) this.withSelfCallGaps(ctx);
  }

  orderedParticipantNames(): string[] {
    return this.participantModels.map((p) => p.name);
  }

  getPosition(participantName: string | undefined): number {
    if (!participantName) return 0;

    const pIndex = this.participantIndexByName.get(participantName);
    if (pIndex === undefined) {
      console.warn(`Participant ${participantName} not found`);
      return 0;
    }

    if (!this.positionsCache) {
      this.positionsCache = find_optimal(this.m);
    }
    const leftGap = this.getParticipantGap(this.participantModels[0]);
    const position = leftGap + this.positionsCache[pIndex];
    return position;
  }

  walkThrough() {
    this.withParticipantGaps(this.participantModels);
    this.withMessageGaps(this.ownableMessages);
  }

  half(participantName: string): number {
    const participant = this.getParticipantModel(participantName);
    return participant ? this._getParticipantWidth(participant) / 2 : 0;
  }

  left(participantName: string): number {
    return this.getPosition(participantName) - this.half(participantName);
  }

  right(participantName: string): number {
    return this.getPosition(participantName) + this.half(participantName);
  }

  getWidth(): number {
    const lastParticipant =
      this.participantModels[this.participantModels.length - 1].name;
    const calculatedWidth =
      this.getPosition(lastParticipant) + this.half(lastParticipant);
    return Math.max(calculatedWidth, 200);
  }

  /** The space right of a participant's lifeline; unbounded for the last. */
  gapAfter(participantName: string): number {
    const index = this.participantIndexByName.get(participantName);
    const next =
      index === undefined ? undefined : this.participantModels[index + 1];
    return next ? this.distance(participantName, next.name) : Infinity;
  }

  distance(left: string, right: string) {
    return this.getPosition(right) - this.getPosition(left);
  }

  getMessageWidth(message: OwnableMessage) {
    const halfSelf = this.half(message.to);
    let messageWidth = this.widthProvider(
      message.signature,
      TextType.MessageContent,
    );
    // hack for creation message
    if (message.type === OwnableMessageType.CreationMessage) {
      messageWidth += halfSelf;
    }
    return messageWidth;
  }

  private withMessageGaps(ownableMessages: OwnableMessage[]) {
    for (const message of ownableMessages) {
      // The message array is shared (cached per parse tree), so derive the
      // effective source locally instead of mutating the message.
      // No target (a self-call with no owner, a call on an empty name, a `new`
      // with no type) means no participant to look up and no gap to widen.
      if (!message.to || message.to === MISSING_CONSTRUCTOR) continue;
      const from = message.from || _STARTER_;
      const indexFrom = this.participantIndexByName.get(from) ?? -1;
      const indexTo = this.participantIndexByName.get(message.to) ?? -1;
      if (indexFrom === -1 || indexTo === -1) {
        console.warn(`Participant ${from} or ${message.to} not found`);
        continue;
      }
      const leftIndex = Math.min(indexFrom, indexTo);
      const rightIndex = Math.max(indexFrom, indexTo);
      const messageWidth = this.getMessageWidth(message);
      this.m[leftIndex][rightIndex] = Math.max(
        messageWidth + ARROW_HEAD_WIDTH + OCCURRENCE_WIDTH,
        this.m[leftIndex][rightIndex],
      );
    }
  }
  /**
   * A self-call's label sits between its lifeline and the next one. It may
   * widen that gap up to MAX_SELF_CALL_GAP; a longer label wraps. A gap that
   * is wider for another reason is used in full. The rightmost participant has
   * no next lifeline: the frame grows for its labels (see WidthOfContext).
   */
  private withSelfCallGaps(ctx: Parameters<typeof layoutOf>[0]) {
    const calls = layoutOf(ctx).infos.flatMap((info) => {
      if (!info.isSelf || (info.kind !== "sync" && info.kind !== "async"))
        return [];
      const index = this.participantIndexByName.get(info.from);
      if (index === undefined || index >= this.participantModels.length - 1)
        return [];
      const assignee = info.assignment?.getText();
      const inset =
        info.senderOccurrenceDepth * OCCURRENCE_BAR_SIDE_WIDTH +
        SELF_CALL_LABEL_INSET;
      const width = measureSelfCallLabelWidth(info.label, assignee);
      return [{ info, index, assignee, inset, reach: inset + width }];
    });
    if (!calls.length) return;
    this.positionsCache = find_optimal(this.m);
    const gap = (index: number) =>
      this.positionsCache![index + 1] - this.positionsCache![index];
    const tight = new Set(
      calls.filter(({ index, reach }) => reach > gap(index)),
    );
    if (!tight.size) return;

    for (const call of calls) {
      const wanted = call.reach + (tight.has(call) ? LABEL_CLEARANCE : 0);
      this.m[call.index][call.index + 1] = Math.max(
        this.m[call.index][call.index + 1],
        Math.min(wanted, MAX_SELF_CALL_GAP),
      );
    }
    this.positionsCache = find_optimal(this.m);
    for (const { info, index, assignee, inset, reach } of tight) {
      if (reach <= gap(index)) continue;
      const lines = wrapSelfCallLabel(
        resolveEmojiInText(info.label),
        Math.max(gap(index) - inset - LABEL_CLEARANCE, MIN_WRAPPED_LABEL),
        assignee ? measureSelfCallLabelWidth("", assignee) : 0,
      );
      if (lines.length > 1) this.selfCallLines.set(info.key, lines);
    }
  }

  private withParticipantGaps(participantModels: IParticipantModel[]) {
    this.m = participantModels.map((_, i) => {
      return participantModels.map((v, j) => {
        return j - i === 1 ? this.getParticipantGap(v) : 0;
      });
    });
  }

  private getParticipantGap(p: IParticipantModel) {
    return this.half(p.left) + this.half(p.name);
  }

  private getParticipantModel(name: string): IParticipantModel | undefined {
    return this.participantModelsByName.get(name);
  }

  private _getParticipantWidth(participant: IParticipantModel) {
    const cachedWidth = this.participantWidthCache.get(participant.name);
    if (cachedWidth != null) {
      return cachedWidth;
    }

    // Calculate base width from participant display name or minimum width
    // Add icon width if the participant has an icon
    // Icon's total width is 32px (24px for icon + 8px for margin)
    const hasIcon = participantHasIcon(participant);
    const iconWidth = hasIcon ? PARTICIPANT_ICON_WIDTH : 0;
    // Emoji character (~16px glyph + em-space) adds width when present
    const emojiWidth = participant.emoji ? 24 : 0;

    const labelWidth = this.widthProvider(
      participantDisplayName(participant),
      TextType.ParticipantName,
    );
    // The «stereotype» row sits above the name row and the box grows to fit
    // whichever is wider, so the slot must as well (#655). Both renderers draw
    // it at the participant font size.
    const stereotypeWidth = participant.stereotype
      ? this.widthProvider(
          `«${participant.stereotype}»`,
          TextType.ParticipantName,
        )
      : 0;
    const participantWidth = Math.max(
      Math.max(
        labelWidth + iconWidth + emojiWidth,
        stereotypeWidth,
        MIN_PARTICIPANT_WIDTH,
      ) + MARGIN,
      this.groupSlotWidths.get(participant.name) ?? 0,
    );

    this.participantWidthCache.set(participant.name, participantWidth);
    return participantWidth;
  }
}
