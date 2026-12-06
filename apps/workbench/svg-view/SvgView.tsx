import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  codeAtom,
  diagramElementAtom,
  enableNumberingAtom,
  identityKeysAtom,
  lifelineReadyAtom,
  modeAtom,
  onSelectAtom,
  paletteAtom,
  participantPreviewAtom,
  participantsAtom,
  RenderMode,
  renderCodeAtom,
  rootContextAtom,
  selectedAtom,
  themeAtom,
} from "@/store/Store";
import { InteractionController } from "@/store/interaction/InteractionController";
import { useActiveSurface, useCan } from "@/store/interaction/useCan";
import { ParticipantStylePanel } from "@/components/DiagramFrame/SeqDiagram/LifeLineLayer/ParticipantStylePanel";
import { StylePanel } from "@/components/DiagramFrame/SeqDiagram/MessageLayer/StylePanel";
import { renderToSvg } from "@/svg/renderToSvg";
import type { SvgTheme } from "@/svg/themes";
import { renderParticipant } from "@/svg/components/participant";
import { ensureDiagramIconsLoaded } from "@/svg/icons";
import { SvgLabels } from "./SvgLabels";
import "./svg-view.css";

/**
 * The live diagram drawn as native SVG, with the participant editor and
 * inline message-label editing on top. The workbench sets it as the diagram
 * view through setDiagramView.
 */
export function SvgView({ naked }: { naked: boolean }) {
  const raw = useAtomValue(codeAtom);
  const gated = useAtomValue(renderCodeAtom);
  const code = gated ?? raw;
  const root = useAtomValue(rootContextAtom);
  const participants = useAtomValue(participantsAtom);
  const ready = useSetAtom(lifelineReadyAtom);
  const theme = useAtomValue(themeAtom);
  const palette = useAtomValue(paletteAtom);
  const enableNumbering = useAtomValue(enableNumberingAtom);
  const mode = useAtomValue(modeAtom);
  const keys = useAtomValue(identityKeysAtom);
  const selected = useAtomValue(selectedAtom);
  const setSelected = useSetAtom(selectedAtom);
  const onSelect = useSetAtom(onSelectAtom);
  const preview = useAtomValue(participantPreviewAtom);
  const setDiagramElement = useSetAtom(diagramElementAtom);
  const canSelect = useCan("select");
  const surface = useActiveSurface();
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<SVGGElement>(null);
  const [iconRevision, setIconRevision] = useState(0);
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
  useLayoutEffect(() => {
    setDiagramElement(container.current);
    return () => setDiagramElement(null);
  }, [setDiagramElement]);
  useLayoutEffect(() => {
    ready(participants.Array().map((p) => p.name));
  }, [participants, ready]);

  const transform = /<g transform="(translate\([^"]+\))">\n/.exec(
    result.innerSvg,
  )?.[1];
  const select = (name: string) => {
    if (!canSelect) return;
    if (surface?.kind === "participantEditor") {
      if (surface.participant !== name) setSelected([name]);
    } else onSelect(name);
  };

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

  return (
    <div
      className={`svg-view ${theme}${naked ? " naked" : ""}`}
      ref={container}
      data-numbering={enableNumbering}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={result.width}
        height={result.height}
        viewBox={result.viewBox}
        aria-label="Sequence diagram"
      >
        <g ref={scene} dangerouslySetInnerHTML={{ __html: result.innerSvg }} />
        {mode !== RenderMode.Static && (
          <g transform={transform}>
            {result.geometry?.participants.map((p) => (
              <rect
                key={keys.name(p.name) ?? p.name}
                className="participant svg-participant-hit"
                data-participant-id={p.name}
                data-cap="select"
                data-selected={selected.includes(p.name)}
                x={p.x - p.width / 2}
                y={p.y}
                width={p.width}
                height={p.height}
                rx={4}
                role="button"
                tabIndex={0}
                aria-label={p.label || p.name}
                onClick={() => select(p.name)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    select(p.name);
                  }
                }}
              />
            ))}
          </g>
        )}
      </svg>
      {mode !== RenderMode.Static && (
        <SvgLabels scene={scene} result={result} root={root} />
      )}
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
