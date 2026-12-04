import { createStatementKey } from "@/positioning/vertical/StatementIdentifier";
import type { StatementCoordinate } from "@/positioning/vertical/StatementCoordinate";
import { _STARTER_, OrderedParticipants } from "@/parser/OrderedParticipants";
import { AllMessages } from "@/parser/MessageCollector";
import { layoutBlock, type LayoutRuntime } from "./vertical/layoutBlock";

export class VerticalCoordinates {
  private readonly statementMap = new Map<string, StatementCoordinate>();
  private readonly creationTops = new Map<string, number>();
  private readonly totalHeight: number;

  constructor(rootContext: any) {
    const rootBlock = rootContext?.block?.() ?? rootContext;

    const participants = OrderedParticipants(rootContext).map((p) => p.name);

    const messages = AllMessages(rootContext);
    const originParticipant =
      messages.length === 0 ? _STARTER_ : messages[0].from || _STARTER_;

    const runtime: LayoutRuntime = {
      participants,
      recordCoordinate: (statement: any, coordinate: StatementCoordinate) => {
        const key = createStatementKey(statement);
        this.statementMap.set(key, coordinate);
      },
      updateCreationTop: (participant: string, top: number) => {
        const paddingTop = top - 8; // .life-line-layer, .pt-2
        this.creationTops.set(participant, paddingTop);
      },
    };

    this.totalHeight = layoutBlock(runtime, rootBlock, originParticipant, 56); // .message-layer, .pt-14
  }

  getCreationTop(participant: string): number | undefined {
    return this.creationTops.get(participant);
  }

  getStatementCoordinate(key: string): StatementCoordinate | undefined {
    return this.statementMap.get(key);
  }

  getTotalHeight(): number {
    return this.totalHeight;
  }
}
