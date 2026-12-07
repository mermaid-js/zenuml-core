import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  codeAtom,
  diagramElementAtom,
  enableNumberingAtom,
  enableWritingAnimationAtom,
  identityKeysAtom,
  lifelineReadyAtom,
  modeAtom,
  paletteAtom,
  participantPreviewAtom,
  participantsAtom,
  RenderMode,
  renderCodeAtom,
  rootContextAtom,
  themeAtom,
} from "@/store/Store";
import { InteractionController } from "@/store/interaction/InteractionController";
import { ParticipantStylePanel } from "@/components/DiagramFrame/SeqDiagram/LifeLineLayer/ParticipantStylePanel";
import { StylePanel } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/StylePanel";
import { renderToSvg } from "@/svg/renderToSvg";
import { trackSourceKeys } from "@/svg/sourceKeys";
import type { SvgTheme } from "@/svg/themes";
import { renderParticipant } from "@/svg/components/participant";
import { ensureDiagramIconsLoaded } from "@/svg/icons";
import { SvgLabels } from "./SvgLabels";
import {
  fragmentAnchors,
  measurer,
  participantAnchors,
  statementsByKey,
  type Box,
  type FragmentAnchor,
  type ParticipantAnchor,
} from "./anchors";
import { SvgParticipants } from "./SvgParticipants";
import { SvgFragments, SvgTitle } from "./SvgTextFields";
import "./svg-view.css";

type Anchors = {
  participants: ParticipantAnchor[];
  title?: { box: Box; text: Element };
  fragments: FragmentAnchor[];
};
const noAnchors: Anchors = { participants: [], fragments: [] };

/**
 * The live diagram drawn as native SVG, with the HTML view's editing
 * controls laid over the drawn elements. The workbench sets it as the
 * diagram view through setDiagramView.
 *
 * The overlay layer comes before the SVG in the DOM, so a query for an
 * editing element finds the overlay before a drawn group of the same class.
 */
export function SvgView({ naked }: { naked: boolean }) {
  const raw = useAtomValue(codeAtom);
  // The same text rootContextAtom parses, so drawing and overlays agree.
  const animated = useAtomValue(enableWritingAnimationAtom);
  const gated = useAtomValue(renderCodeAtom);
  const code = (animated ? gated : null) ?? raw;
  const root = useAtomValue(rootContextAtom);
  const participants = useAtomValue(participantsAtom);
  const ready = useSetAtom(lifelineReadyAtom);
  const theme = useAtomValue(themeAtom);
  const palette = useAtomValue(paletteAtom);
  const enableNumbering = useAtomValue(enableNumberingAtom);
  const mode = useAtomValue(modeAtom);
  const keys = useAtomValue(identityKeysAtom);
  const preview = useAtomValue(participantPreviewAtom);
  const setDiagramElement = useSetAtom(diagramElementAtom);
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<SVGGElement>(null);
  const [iconRevision, setIconRevision] = useState(0);
  const [anchors, setAnchors] = useState<Anchors>(noAnchors);
  // The overlays find statements by source key; record them from now on.
  trackSourceKeys(true);
  useLayoutEffect(() => {
    let valid = true;
    const source = preview?.type
      ? code + "\n@" + preview.type + " PreviewIcon"
      : code;
    void ensureDiagramIconsLoaded(source).then(() => {
      if (valid) setIconRevision((count) => count + 1);
    });
    return () => {
      valid = false;
    };
  }, [code, preview?.type]);
  const result = useMemo(
    () =>
      renderToSvg(code, {
        theme: theme as SvgTheme,
        palette,
        enableNumbering: true,
      }),
    // iconRevision redraws once the icons the code names have loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [code, theme, palette, iconRevision],
  );
  // React rewrites innerHTML whenever this object changes, which would
  // detach every drawn element the overlays measured and hide.
  const drawing = useMemo(() => ({ __html: result.innerSvg }), [result]);
  useLayoutEffect(() => {
    setDiagramElement(container.current);
    return () => setDiagramElement(null);
  }, [setDiagramElement]);
  useLayoutEffect(() => {
    ready(participants.Array().map((p) => p.name));
  }, [participants, ready]);

  useLayoutEffect(() => {
    const g = scene.current;
    if (!g?.ownerSVGElement) return;
    const measure = measurer(g.ownerSVGElement);
    const title = g.querySelector(":scope > text.frame-title");
    setAnchors({
      participants: participantAnchors(g, measure, (name) => keys.name(name)),
      title: title ? { box: measure(title), text: title } : undefined,
      fragments: fragmentAnchors(g, result, statementsByKey(root), measure),
    });
  }, [result, root, keys]);

  useLayoutEffect(() => {
    const participant =
      preview &&
      result.geometry?.participants.find((p) => p.name === preview.name);
    if (!participant) return;
    const target = scene.current?.querySelector<SVGGElement>(
      `[data-participant="${CSS.escape(participant.name)}"]`,
    );
    if (!target) return;
    const original = target.innerHTML;
    const replacement = renderParticipant({
      ...participant,
      color: preview.color ?? participant.color,
      type: preview.type ?? participant.type,
    });
    target.innerHTML = replacement.slice(
      replacement.indexOf(">") + 1,
      replacement.lastIndexOf("</g>"),
    );
    return () => {
      target.innerHTML = original;
    };
  }, [preview, result]);

  const editable = mode !== RenderMode.Static;
  return (
    <div
      className={`zenuml sequence-diagram svg-view ${theme}${naked ? " naked" : ""}`}
      ref={container}
      data-numbering={enableNumbering}
    >
      {editable && (
        <div className="svg-overlays">
          {!naked && (
            <div className="header">
              <SvgTitle
                root={root}
                box={anchors.title?.box}
                text={anchors.title?.text}
              />
            </div>
          )}
          <SvgParticipants anchors={anchors.participants} />
          <SvgFragments anchors={anchors.fragments} />
          <SvgLabels scene={scene} result={result} root={root} />
        </div>
      )}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={result.width}
        height={result.height}
        viewBox={result.viewBox}
        aria-label="Sequence diagram"
      >
        <g ref={scene} dangerouslySetInnerHTML={drawing} />
      </svg>
      {mode === RenderMode.Dynamic && (
        <>
          <ParticipantStylePanel />
          <StylePanel />
          <InteractionController />
        </>
      )}
    </div>
  );
}
