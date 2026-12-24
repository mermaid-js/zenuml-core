import type { Coordinates } from "@/positioning/Coordinates";
import { contextFrame } from "@/positioning/ContextFrame";
import { TotalWidth } from "@/components/DiagramFrame/SeqDiagram/WidthOfContext";
import {
  coordinatesAtom,
  enableNumberingAtom,
  rootContextAtom,
} from "@/store/Store";
import {
  fragmentMinimumWidth,
  fragmentHeaderWidth,
} from "@/positioning/FragmentHeaderWidth";
import { fitFragment } from "@/positioning/SelfCallFit";
import { FRAGMENT_MIN_WIDTH } from "@/positioning/Constants";
import { useEffect, useMemo, useState } from "react";
import { statementInfosOf } from "@/svg/walkStatements";
import { useIdentityKey } from "@/store/useIdentityKey";

import { depthOnParticipant } from "@/parser/depthOnParticipant";
import Anchor2 from "@/positioning/Anchor2";
import { centerOf } from "../utils";
import { createStore, useAtomValue, useStore } from "jotai";

type Store = ReturnType<typeof createStore>;

function offsetFromOrigin(
  coordinates: Coordinates,
  context: any,
  origin: string,
  frame: ReturnType<typeof contextFrame>,
) {
  const padding = frame.border.left + frame.halfLeft;
  if (!origin || origin === frame.left) return padding;
  const anchor = new Anchor2(
    centerOf(coordinates, origin),
    depthOnParticipant(context, origin),
  );
  return (
    new Anchor2(centerOf(coordinates, frame.left), 0).centerToCenter(anchor) +
    padding
  );
}

export function getOffsetX(store: Store, context: any, origin: string) {
  const coordinates = store.get(coordinatesAtom);
  return offsetFromOrigin(
    coordinates,
    context,
    origin,
    contextFrame(context, coordinates),
  );
}

export const useFragmentData = (
  context: any,
  origin: string,
  header?: { label: string; number?: string },
) => {
  const store = useStore();
  const enableNumbering = useAtomValue(enableNumberingAtom);
  const coordinates = useAtomValue(coordinatesAtom);
  const headerLabel = header?.label;
  const headerNumber = header?.number;
  const headerMinWidth = useMemo(() => {
    if (headerLabel == null) return FRAGMENT_MIN_WIDTH;
    const infos = statementInfosOf(store.get(rootContextAtom));
    const own = infos.find((info) => info.statNode === context);
    if (!own)
      return Math.max(
        FRAGMENT_MIN_WIDTH,
        fragmentHeaderWidth(
          headerLabel,
          enableNumbering ? headerNumber : undefined,
        ),
      );
    const minimum = fragmentMinimumWidth(
      own,
      infos,
      coordinates,
      enableNumbering,
      headerLabel,
      headerNumber,
    );
    return fitFragment(own, infos, coordinates, enableNumbering, minimum).width;
  }, [context, store, headerLabel, headerNumber, enableNumbering, coordinates]);
  const [collapsed, setCollapsed] = useState(false);
  const toggleCollapse = () => {
    setCollapsed((prev) => !prev);
  };

  // Expand again only when the fragment becomes another element, not on every
  // parse: each parse creates a new context, the identity key survives it.
  const identityKey = useIdentityKey(context);
  useEffect(() => {
    setCollapsed(false);
  }, [identityKey]);

  const frame = contextFrame(context, coordinates);
  const offsetX = offsetFromOrigin(coordinates, context, origin, frame);
  const paddingLeft = frame.border.left + frame.halfLeft;

  const fragmentStyle = {
    // +1px for the border of the fragment
    transform: "translateX(" + (offsetX + 1) * -1 + "px)",
    width: TotalWidth(context, coordinates, frame) + "px",
    minWidth: headerMinWidth + "px",
  };

  return {
    collapsed,
    toggleCollapse,
    offsetX,
    paddingLeft,
    fragmentStyle,
    border: frame.border,
    halfLeftParticipant: frame.halfLeft,
    leftParticipant: frame.left,
  };
};
