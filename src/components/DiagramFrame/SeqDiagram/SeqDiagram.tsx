import { dividerWidth } from "@/svg/components/divider";
import FrameBuilder from "@/parser/FrameBuilder";
import {
  coordinatesAtom,
  enableNumberingAtom,
  diagramElementAtom,
  modeAtom,
  paletteAtom,
  RenderMode,
  rootContextAtom,
  themeAtom,
} from "@/store/Store";
import { useAtomValue, useSetAtom } from "jotai";
import {
  CSSProperties,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { statementInfosOf } from "@/svg/walkStatements";
import { fragmentMinimumWidth } from "@/positioning/FragmentHeaderWidth";
import { contextFrame } from "@/positioning/ContextFrame";
import { fitDiagram, fitFragment } from "@/positioning/SelfCallFit";
import { TotalWidth } from "./WidthOfContext";
import "./SeqDiagram.css";
import { cn } from "@/utils/cn";
import { LifeLineLayer } from "./LifeLineLayer/LifeLineLayer";
import { MessageLayer } from "./MessageLayer/MessageLayer";
import { ParticipantInsertControls } from "./LifeLineLayer/ParticipantInsertControls";
import { ParticipantStylePanel } from "./LifeLineLayer/ParticipantStylePanel";
import { EmptyDiagramPrompt } from "./EmptyDiagramPrompt";
import { InteractionController } from "@/store/interaction/InteractionController";
import { paletteCssVariables } from "@/surface";
import { useWritingMotion } from "@/writing/useWritingMotion";

export const SeqDiagram = (props: {
  className?: string;
  style?: CSSProperties;
  ref?: React.Ref<HTMLDivElement>;
}) => {
  const theme = useAtomValue(themeAtom);
  const palette = useAtomValue(paletteAtom);
  const mode = useAtomValue(modeAtom);
  const rootContext = useAtomValue(rootContextAtom);
  const coordinates = useAtomValue(coordinatesAtom);
  const enableNumbering = useAtomValue(enableNumberingAtom);
  const isEmpty = useMemo(
    () => coordinates.orderedParticipantNames().length === 0,
    [coordinates],
  );
  const setDiagramElement = useSetAtom(diagramElementAtom);

  const diagramRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setDiagramElement(diagramRef.current);
  });

  // ADR 0009, Decision 4: off unless the internal motion flag is on.
  useWritingMotion(diagramRef, rootContext);

  useImperativeHandle(props.ref, () => {
    return diagramRef.current!;
  });

  const rootFrame = useMemo(
    () => contextFrame(rootContext, coordinates),
    [coordinates, rootContext],
  );
  const frameBorderLeft = rootFrame.border.left;

  const width = useMemo(() => {
    const contextWidth = TotalWidth(rootContext, coordinates, rootFrame);
    //   [MessageLayer width] <- contextWidth
    //  [Frame width        ]
    // || <- frameBorderLeft extra width provided by container
    const infos = statementInfosOf(rootContext);
    const participants = coordinates.orderedParticipantNames();
    const builder = new FrameBuilder(participants);
    let contentWidth = contextWidth - frameBorderLeft;
    for (const info of infos) {
      if (info.kind === "divider") {
        const widthNeeded = dividerWidth(info.label);
        if (widthNeeded > coordinates.getWidth())
          contentWidth = Math.max(contentWidth, widthNeeded + 4);
      }
      if (info.kind !== "fragment") continue;
      const frame = contextFrame(info.statNode, coordinates, builder);
      if (!frame.left) continue;
      const minimum = fragmentMinimumWidth(
        info,
        infos,
        coordinates,
        enableNumbering,
      );
      const fitted = fitFragment(
        info,
        infos,
        coordinates,
        enableNumbering,
        minimum,
      );
      contentWidth = Math.max(
        contentWidth,
        frame.x + minimum,
        fitted.right ?? 0,
      );
    }
    return fitDiagram(infos, coordinates, enableNumbering, contentWidth);
  }, [rootContext, coordinates, rootFrame, frameBorderLeft, enableNumbering]);

  return (
    <div
      className={cn(
        "zenuml sequence-diagram relative box-border text-left overflow-visible px-2.5",
        theme,
        props.className,
      )}
      style={{
        ...props.style,
        ...(palette ? paletteCssVariables(palette) : {}),
      }}
      ref={diagramRef}
    >
      {/* Selection click-away belongs to `InteractionController` (ADR 0002,
          P4): it clears participant and message selection on `pointerdown`. */}
      {/* .zenuml is used to make sure tailwind css takes effect when naked == true;
      .bg-skin-base is repeated because .zenuml reset it to default theme. */}
      <div
        style={{ paddingLeft: `${frameBorderLeft}px` }}
        className="relative z-container"
      >
        {mode === RenderMode.Dynamic ? (
          <>
            {isEmpty && <EmptyDiagramPrompt />}
            {/* Why do we have two `life-line-layer`s? This is introduced when we add support of
              floating participant. Essentially, the Participant labels must be on the top
              of message layer and the lines of lifelines must be under the message layer. */}
            <LifeLineLayer
              leftGap={frameBorderLeft}
              context={rootContext?.head()}
              renderLifeLine
            />
            <MessageLayer
              context={rootContext?.block()}
              style={{ width: `${width}px` }}
            />
            <LifeLineLayer
              leftGap={frameBorderLeft}
              context={rootContext?.head()}
              renderParticipants
            />
            {/* Insert controls on a separate layer above participants.
               pointer-events: none lets clicks pass through to the participant
               layer below; individual "+" buttons opt back in. */}
            <div
              className="absolute h-full top-0 pt-2"
              style={{
                width: `calc(100% - ${frameBorderLeft}px)`,
                pointerEvents: "none",
                zIndex: 40,
              }}
            >
              <div className="relative grow h-full">
                <ParticipantInsertControls />
              </div>
            </div>
            <ParticipantStylePanel />
            <InteractionController />
          </>
        ) : (
          <>
            <LifeLineLayer
              leftGap={frameBorderLeft}
              context={rootContext?.head()}
              renderParticipants
              renderLifeLine
            />
            <MessageLayer
              context={rootContext?.block()}
              style={{ width: `${width}px` }}
            />
          </>
        )}
      </div>
    </div>
  );
};
