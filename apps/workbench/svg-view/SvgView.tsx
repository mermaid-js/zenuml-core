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
import { useLabels } from "./labels";
import { svgLayoutAtom } from "./layout";
import { useStickyDrawing, useStickyOffsets } from "./sticky";
import { SvgMessageLayer } from "./SvgRows";
import {
  fragmentAnchors,
  measurer,
  occurrenceAnchors,
  participantAnchors,
  statementsByKey,
  type Box,
  type FragmentAnchor,
  type OccurrenceAnchor,
  type ParticipantAnchor,
} from "./anchors";
import {
  SvgGapHandles,
  SvgMessageCreate,
  SvgParticipantInsert,
  type Origin,
} from "./SvgInsertion";
import { EmptyDiagramPrompt } from "@/components/DiagramFrame/SeqDiagram/EmptyDiagramPrompt";
import { SvgParticipants } from "./SvgParticipants";
import { SvgTitle } from "./SvgTextFields";
import { keepFocusAfterEdit } from "./focus";
import "./svg-view.css";

type Anchors = {
  /** Counts measurements, so controls that measure the overlays remount. */
  revision: number;
  /** The content group's origin: where layout coordinates start. */
  origin: Origin;
  participants: ParticipantAnchor[];
  title?: { box: Box; text: Element };
  fragments: FragmentAnchor[];
  occurrences: OccurrenceAnchor[];
};
const noAnchors: Anchors = {
  revision: 0,
  origin: { x: 0, y: 0 },
  participants: [],
  fragments: [],
  occurrences: [],
};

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
  // The code whose icons have loaded: render() resolves only after that.
  const [iconsFor, setIconsFor] = useState<string | null>(null);
  const [anchors, setAnchors] = useState<Anchors>(noAnchors);
  // The overlays find statements by source key; record them from now on.
  trackSourceKeys(true);
  useLayoutEffect(() => {
    let valid = true;
    const source = preview?.type
      ? code + "\n@" + preview.type + " PreviewIcon"
      : code;
    void ensureDiagramIconsLoaded(source).then(() => {
      if (!valid) return;
      setIconRevision((count) => count + 1);
      setIconsFor(code);
    });
    return () => {
      valid = false;
    };
  }, [code, preview?.type]);
  const layout = useAtomValue(svgLayoutAtom);
  const result = useMemo(
    () =>
      renderToSvg(code, {
        theme: theme as SvgTheme,
        palette,
        enableNumbering: true,
        layout,
        separableFrameBackground: true,
      }),
    // iconRevision redraws once the icons the code names have loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [code, theme, palette, iconRevision, layout],
  );
  // React rewrites innerHTML whenever this object changes, which would
  // detach every drawn element the overlays measured and hide.
  const drawing = useMemo(() => ({ __html: result.innerSvg }), [result]);
  useLayoutEffect(() => {
    setDiagramElement(container.current);
    return () => setDiagramElement(null);
  }, [setDiagramElement]);
  useLayoutEffect(() => {
    if (iconsFor === code) ready(participants.Array().map((p) => p.name));
  }, [participants, ready, iconsFor, code]);

  useLayoutEffect(() => {
    const g = scene.current;
    if (!g?.ownerSVGElement) return;
    const measure = measurer(g.ownerSVGElement);
    const title = g.querySelector(":scope > text.frame-title");
    const content = g.querySelector<SVGGElement>(":scope > g[transform]");
    const shift = content?.transform.baseVal.consolidate()?.matrix;
    const statements = statementsByKey(root);
    setAnchors((previous) => ({
      revision: previous.revision + 1,
      origin: { x: shift?.e ?? 0, y: shift?.f ?? 0 },
      participants: participantAnchors(g, measure, (name) => keys.name(name)),
      title: title ? { box: measure(title), text: title } : undefined,
      fragments: fragmentAnchors(g, result, statements, measure),
      occurrences: occurrenceAnchors(g, result, statements, measure),
    }));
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

  const labels = useLabels(scene, result, root);
  const sticky = useStickyOffsets(
    anchors.participants,
    anchors.origin,
    result.height,
  );
  useStickyDrawing(scene, sticky, drawing);
  const dynamic = mode === RenderMode.Dynamic;
  const participantsBottom = anchors.participants.reduce(
    (bottom, { box }) => Math.max(bottom, box.top + box.height),
    anchors.origin.y,
  );
  return (
    <div
      className={`zenuml sequence-diagram svg-view ${theme}${naked ? " naked" : ""}`}
      ref={container}
      data-numbering={enableNumbering}
    >
      {/* Static mode keeps them: collapse is live there (ADR 0002), and the
          policy turns every other control off. */}
      <div
        className="svg-overlays hide-export"
        onKeyDownCapture={keepFocusAfterEdit}
      >
        {!naked && (
          <div className="header">
            {/* Static mode cannot edit the title; its plain text would
                paint over the drawn one. */}
            {dynamic && (
              <SvgTitle
                root={root}
                box={anchors.title?.box}
                text={anchors.title?.text}
              />
            )}
          </div>
        )}
        {dynamic && (
          <SvgGapHandles
            root={root}
            origin={anchors.origin}
            width={result.geometry?.width ?? 0}
            emptyTop={participantsBottom + 8}
            headersBottom={participantsBottom}
          />
        )}
        <SvgMessageLayer
          root={root}
          origin={anchors.origin}
          width={result.geometry?.width ?? 0}
          labels={labels}
          fragments={anchors.fragments}
          occurrences={anchors.occurrences}
        />
        <SvgParticipants anchors={anchors.participants} sticky={sticky} />
        {dynamic && (
          <SvgParticipantInsert
            key={anchors.revision}
            boxes={anchors.participants.map((p) => p.box)}
          />
        )}
        <SvgMessageCreate />
      </div>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={result.width}
        height={result.height}
        viewBox={result.viewBox}
        aria-label="Sequence diagram"
      >
        <g ref={scene} dangerouslySetInnerHTML={drawing} />
      </svg>
      {dynamic && participants.Size() === 0 && <EmptyDiagramPrompt />}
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
