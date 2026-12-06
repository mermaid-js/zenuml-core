export type Position = [number, number];

// Name of the implicit participant that owns top-level messages.
export const _STARTER_ = "_STARTER_";

/** What a declaration or an occurrence says about a participant. */
interface ParticipantFields {
  stereotype?: string;
  width?: number;
  groupId?: number | string;
  explicit?: boolean;
  isStarter?: boolean;
  label?: string;
  type?: string;
  color?: string;
  // A declaration without a comment reads `null`.
  comment?: string | null;
  assignee?: string;
  emoji?: string;
}

// The first value given for a field wins. `ToValue` lists them in this order.
const FIELDS = [
  "stereotype",
  "width",
  "groupId",
  "explicit",
  "isStarter",
  "label",
  "type",
  "color",
  "comment",
  "assignee",
  "emoji",
] as const;

interface ParticipantOptions extends ParticipantFields {
  position?: Position;
  // Range of the name token itself, even when `position` points at a label.
  namePosition?: Position;
  assigneePosition?: Position;
}

export const blankParticipant = {
  name: "",
  color: undefined as string | undefined,
  comment: undefined as string | undefined,
  explicit: undefined as boolean | undefined,
  groupId: undefined as number | string | undefined,
  isStarter: undefined as boolean | undefined,
  label: undefined as string | undefined,
  stereotype: undefined as string | undefined,
  type: undefined as string | undefined,
  width: undefined as number | undefined,
  assignee: undefined as string | undefined,
  emoji: undefined as string | undefined,
  positions: new Set<Position>(),
  assigneePositions: new Set<Position>(),
};

type FieldValues = {
  [K in (typeof FIELDS)[number]]: ParticipantFields[K];
};

// The class below assigns each field from `FIELDS`.
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface Participant extends FieldValues {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Participant {
  name: string;
  positions: Set<Position> = new Set();
  assigneePositions: Set<Position> = new Set();

  constructor(name: string, options: ParticipantOptions) {
    this.name = name;
    this.mergeOptions(options);
  }

  public mergeOptions(options: ParticipantOptions) {
    this.stereotype ||= options.stereotype;
    this.width ||= options.width;
    this.groupId ||= options.groupId;
    this.explicit ||= options.explicit;
    this.isStarter ||= options.isStarter;
    this.label ||= options.label;
    this.type ||= options.type;
    this.color ||= options.color;
    this.comment ||= options.comment;
    this.assignee ||= options.assignee;
    this.emoji ||= options.emoji;
  }

  public AddPosition(position: Position) {
    this.positions.add(position);
  }

  public ToValue() {
    const value = { name: this.name } as { name: string } & FieldValues;
    for (const field of FIELDS)
      (value as Record<string, unknown>)[field] = this[field];
    return {
      ...value,
      positions: this.positions,
      assigneePositions: this.assigneePositions,
    };
  }
}

export class Participants {
  private participants = new Map<string, Participant>();
  // Every occurrence of each participant's name token. `Participant.positions`
  // holds display ranges instead (the `as` label when there is one, for inline
  // canvas editing); an identifier rename needs these.
  private namePositions = new Map<string, Set<Position>>();

  public Add(name: string, options: ParticipantOptions = {}): void {
    if (!name) {
      throw new Error("Participant name is required");
    }
    let participant = this.Get(name);
    if (!participant) {
      participant = new Participant(name, options);
      this.participants.set(name, participant);
    } else {
      participant?.mergeOptions(options);
    }

    // Add positions
    const { position, namePosition, assigneePosition } = options;
    if (position) {
      participant.AddPosition(position);
    }
    let namePositions = this.namePositions.get(name);
    if (!namePositions) {
      namePositions = new Set();
      this.namePositions.set(name, namePositions);
    }
    if (namePosition) {
      namePositions.add(namePosition);
    }
    if (assigneePosition) {
      participant.assigneePositions.add(assigneePosition);
    }
  }

  // Returns an array of participants that are deduced from messages
  // It does not include the Starter.
  ImplicitArray() {
    return this.Array().filter((p) => !this.Get(p.name)?.explicit);
  }

  // Items in entries are in the order of entry insertion:
  // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map
  Array() {
    return Array.from(this.participants.entries()).map((entry) => entry[1]);
  }

  Names() {
    return Array.from(this.participants.keys());
  }

  First() {
    return this.participants.values().next().value;
  }

  Get(name: string) {
    return this.participants.get(name);
  }

  Size() {
    return this.participants.size;
  }

  Starter() {
    for (const participant of this.participants.values()) {
      if (participant.isStarter) {
        return participant;
      }
    }
    return undefined;
  }

  GetPositions(name: string) {
    return this.participants.get(name)?.positions;
  }

  GetNamePositions(name: string) {
    return this.namePositions.get(name);
  }

  GetAssigneePositions(name: string) {
    return this.participants.get(name)?.assigneePositions;
  }
}
