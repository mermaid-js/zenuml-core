import {
  codeAtom,
  DEFAULT_THEME,
  enableDividerInsertionAtom,
  enableNumberingAtom,
  enableMessageInsertionAtom,
  enableMessageReorderAtom,
  enableMultiThemeAtom,
  enableParticipantInsertionAtom,
  enableParticipantStyleEditingAtom,
  enableScopedThemingAtom,
  enableWritingAnimationAtom,
  writingMotionAtom,
  type WritingMotion,
  lifelineReadyAtom,
  modeAtom,
  paletteAtom,
  onContentChangeAtom,
  onEventEmitAtom,
  onThemeChangeAtom,
  RenderMode,
  renderCodeAtom,
  committedRenderRevisionAtom,
  renderRevisionAtom,
  stickyOffsetAtom,
  themeAtom,
} from "./store/Store";
import { DiagramFrame } from "./components/DiagramFrame/DiagramFrame";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { VERSION } from "./version.ts";
import Parser from "./parser/index";
import { shownOf, WritingGate } from "./writing/WritingGate";
import colorString from "color-string";

import "./assets/tailwind.css";
import "./assets/tailwind-preflight.less";
import "./components/Cosmetic.scss";
import "./components/Cosmetic-blue.scss";
import "./components/Cosmetic-black-white.scss";
import "./components/Cosmetic-star-uml.scss";
import "./components/theme-blue-river.scss";

import { clearCache } from "./utils/RenderingCache";
import { useDiagramView } from "./diagramView";
import { waitForRenderingReady } from "./store/waitForRenderingReady";
import { createRoot } from "react-dom/client";
import { StrictMode, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { createStore, Provider, useAtomValue, useSetAtom } from "jotai";
import type { ParseResult } from "./parser/ParseResult";
export type { ParseResult, ErrorDetail } from "./parser/ParseResult";
import { SeqDiagram } from "./components/DiagramFrame/SeqDiagram/SeqDiagram.tsx";
export { renderToSvg } from "./svg/renderToSvg";
export { ensureDiagramIconsLoaded } from "./svg/icons";
import {
  ensureDiagramFontsLoaded,
  getDiagramFontFaceCss,
  setDiagramFontUrl,
} from "./svg/fonts/ensureDiagramFontsLoaded";
export { ensureDiagramFontsLoaded, getDiagramFontFaceCss, setDiagramFontUrl };
export type { DiagramFontFamily } from "./svg/fonts/ensureDiagramFontsLoaded";
export type { RenderResult, RenderOptions } from "./svg/renderToSvg";
export type { RenderSurface } from "./surface";
export type { DiagramPalette } from "./surface";
export type { SvgTheme } from "./svg/themes";
export type { ExportOptions } from "./exportBackground";
import { exportCanvas, exportSvg } from "./exportBackground";
import type { ExportOptions } from "./exportBackground";
import type { DiagramPalette, RenderSurface } from "./surface";

const RenderCommit = () => {
  const revision = useAtomValue(renderRevisionAtom);
  const acknowledge = useSetAtom(committedRenderRevisionAtom);
  useLayoutEffect(() => {
    acknowledge((previous) => Math.max(previous, revision));
  }, [revision, acknowledge]);
  return null;
};

// Optional flags keep their stored value. These writes occur only after a
// render wins the debounce and font-load race.
const committedFlags = {
  enableMultiTheme: enableMultiThemeAtom,
  enableNumbering: enableNumberingAtom,
  enableParticipantInsertion: enableParticipantInsertionAtom,
  enableMessageInsertion: enableMessageInsertionAtom,
  enableDividerInsertion: enableDividerInsertionAtom,
  enableParticipantStyleEditing: enableParticipantStyleEditingAtom,
  enableMessageReorder: enableMessageReorderAtom,
};
const flagNames = Object.keys(
  committedFlags,
) as (keyof typeof committedFlags)[];
const noop = () => {};

/**
 * Omitted options may keep a stored value or reset it. In particular, theme
 * and palette keep their previous values, but passing palette: undefined
 * explicitly clears the palette. Scope, mode, and sticky offset reset.
 * Editing flags keep their previous values and apply after the debounce.
 */
export interface Config {
  theme?: string;
  palette?: DiagramPalette;
  enableScopedTheming?: boolean;
  onThemeChange?: (data: { theme: string; scoped?: boolean }) => void;
  stickyOffset?: number | false;
  onContentChange?: (code: string) => void;
  mode?: string;
  enableMultiTheme?: boolean;
  enableNumbering?: boolean;
  enableParticipantInsertion?: boolean;
  enableMessageInsertion?: boolean;
  enableDividerInsertion?: boolean;
  enableParticipantStyleEditing?: boolean;
  enableMessageReorder?: boolean;
  /**
   * Emits a single trackEvent for each completed edit, not each keystroke,
   * hover, or drag frame. The payload is { label, action, category: "sequence" },
   * never diagram text. This callback resets if omitted on a committed render.
   */
  onEventEmit?: (name: string, data: unknown) => void;
  /** Opt in to the writing gate (ADR 0009). */
  enableWritingAnimation?: boolean;
}

function DiagramView({ naked }: { naked: boolean }) {
  const View = useDiagramView();
  if (View) return <View naked={naked} />;
  return naked ? <SeqDiagram /> : <DiagramFrame />;
}

export default class ZenUml {
  static readonly version = VERSION;
  // UMD Compatibility Layer - Support both window.zenuml and window.zenuml.default
  // The problem was introduced at commit 4c46879f when we remove the named export VueSequence
  static readonly default = ZenUml; // Self-reference for UMD compatibility
  /** See {@link setDiagramFontUrl}; also reachable from the UMD global. */
  static readonly setDiagramFontUrl = setDiagramFontUrl;

  private readonly el: HTMLElement;
  private _code: string | undefined;
  private _theme: string | undefined;
  private readonly store: ReturnType<typeof createStore>;
  private _currentTimeout: NodeJS.Timeout | undefined;
  private _lastRenderingCostMilliseconds = 0;
  private initialRender = true;
  private revision = 0;
  private pendingRenders: {
    resolve: (value: ZenUml) => void;
    reject: (reason: unknown) => void;
  }[] = [];
  /** ADR 0009: the gate's state. `_currentTimeout` stays the one timer. */
  private readonly writingGate = new WritingGate((text) =>
    shownOf(text.trim() ? Parser.RootContext(text) : null),
  );
  constructor(
    el: HTMLElement | string,
    naked: boolean = false,
    initial?: Pick<Config, "theme" | "palette">,
  ) {
    this.el = typeof el === "string" ? document.querySelector(el)! : el;
    this.store = createStore();
    this._theme = initial?.theme;
    this.store.set(themeAtom, initial?.theme || DEFAULT_THEME);
    this.store.set(paletteAtom, initial?.palette);

    this.store.sub(themeAtom, () => {
      this.store.get(onThemeChangeAtom)({
        theme: this.store.get(themeAtom),
        scoped: this.store.get(enableScopedThemingAtom),
      });
    });

    createRoot(this.el).render(
      <StrictMode>
        <Provider store={this.store}>
          {/* Tailwind utilities are scoped to descendants of .zenuml. */}
          <div className="zenuml" style={{ display: "inline-block" }}>
            <RenderCommit />
            <ErrorBoundary>
              <DiagramView naked={naked} />
            </ErrorBoundary>
          </div>
        </Provider>
      </StrictMode>,
    );
  }

  render(
    code: string | undefined,
    config: Config | undefined,
  ): Promise<ZenUml> {
    if (this._currentTimeout) {
      clearTimeout(this._currentTimeout);
      this._currentTimeout = undefined;
    }
    const revision = ++this.revision;
    this._code = code === undefined ? this._code : code;
    this._theme = config?.theme || this._theme;
    this.setRenderOptions(config ?? {});

    const result = new Promise<ZenUml>((resolve, reject) => {
      this.pendingRenders.push({ resolve, reject });
    });

    // ADR 0009: the gate must see every input before the debounce merges calls.
    const raw = this._code || "";
    const gate = this.writingGate;
    let gated =
      this.store.get(enableWritingAnimationAtom) &&
      this.store.get(modeAtom) === RenderMode.Dynamic &&
      !this.initialRender &&
      code !== undefined;
    if (gated) {
      gate.input(raw, performance.now());
      gated = !gate.bulk;
    }
    if (!gated) gate.reset(raw);

    const run = gated
      ? () => this.writingStep("frame", config, revision)
      : () => this.commitFrame(config, revision, raw);
    if (this.initialRender) {
      // Debouncing the first frame left the Mermaid Live Editor blank.
      this.initialRender = false;
      run();
    } else {
      this.schedule(run, this.calculateDebounceMilliseconds());
    }
    return result;
  }

  /**
   * @internal ADR 0009, Decision 4: turns writing-time motion on for this
   * diagram. Not a `Config` option and not a supported API: only the
   * prototype and trial pages call it, until gates G5 and G6 pass. `"gated"`
   * plays only while `enableWritingAnimation` is on; `"raw"` plays on every
   * raw frame, without the gate (the trial's arm B).
   */
  _setWritingMotion(motion: WritingMotion) {
    this.store.set(writingMotionAtom, motion);
  }

  private schedule(run: () => void, delay: number) {
    this._currentTimeout = setTimeout(run, delay);
  }

  /**
   * One step of the writing gate (ADR 0009, Decision 2): the first frame
   * after the debounce, then dwell, loss-hold and idle-flush steps. Each step
   * arms at most one timer, `_currentTimeout`; a new `render()` clears it.
   */
  private writingStep(
    step: "frame" | "settle",
    config: Config | undefined,
    revision: number,
  ) {
    this._currentTimeout = undefined;
    if (revision !== this.revision) return;
    const now = performance.now();
    const gate = this.writingGate;
    const res =
      step === "frame"
        ? gate.frame(now)
        : gate.lossExpired(now)
          ? gate.force(now)
          : gate.settle(now);
    const later = () => {
      const at = Math.min(
        res.wait === null ? Infinity : now + res.wait,
        gate.idleAt,
      );
      this.schedule(
        () => this.writingStep("settle", config, this.revision),
        Math.max(0, at - now),
      );
    };
    if (res.text === null) {
      later();
      return;
    }
    const frameRevision = step === "frame" ? revision : ++this.revision;
    this.commitFrame(config, frameRevision, res.text, later);
  }

  private commitFrame(
    config: Config | undefined,
    revision: number,
    text: string,
    later?: () => void,
  ) {
    void this.doRender(config, revision, text).then(
      () => {
        if (revision !== this.revision) return;
        this.writingGate.committed(text);
        if (later && !this.writingGate.settled) later();
        else
          for (const pending of this.pendingRenders.splice(0))
            pending.resolve(this);
      },
      (error) => {
        if (revision === this.revision) {
          for (const pending of this.pendingRenders.splice(0))
            pending.reject(error);
        }
      },
    );
  }

  private setRenderOptions(config: Config) {
    const store = this.store;
    store.set(
      stickyOffsetAtom,
      config.stickyOffset == null ? 0 : config.stickyOffset,
    );
    if (config.theme) store.set(themeAtom, config.theme);
    if (Object.prototype.hasOwnProperty.call(config, "palette")) {
      store.set(paletteAtom, config.palette);
    }
    // Theme subscribers observe the previous scope, so keep this write after theme.
    store.set(
      enableScopedThemingAtom,
      config.enableScopedTheming ? config.enableScopedTheming : false,
    );
    // prettier-ignore
    store.set(modeAtom, (config.mode ? config.mode : RenderMode.Dynamic) as RenderMode);
    if (config.enableWritingAnimation !== undefined) {
      store.set(enableWritingAnimationAtom, config.enableWritingAnimation);
    }
  }

  private setCommittedOptions(config: Config) {
    const store = this.store;
    store.set(
      onContentChangeAtom,
      config.onContentChange ? config.onContentChange : noop,
    );
    store.set(
      onThemeChangeAtom,
      config.onThemeChange ? config.onThemeChange : noop,
    );
    store.set(onEventEmitAtom, config.onEventEmit ? config.onEventEmit : noop);
    for (const name of flagNames) {
      if (config[name] !== undefined)
        store.set<boolean, [boolean], void>(committedFlags[name], config[name]);
    }
  }

  /**
   * Renders `text`: the raw code, or the gated text while
   * `enableWritingAnimation` holds a line. `codeAtom` always gets the raw code.
   */
  private async doRender(
    config: Config | undefined,
    revision = this.revision,
    text = this._code || "",
  ) {
    // Text is measured during render; the face must be available first.
    await ensureDiagramFontsLoaded();
    if (revision !== this.revision) return;
    const start = performance.now();
    clearCache();
    this.setCommittedOptions(config ?? {});
    const raw = this._code || "";
    const renderCode = text === raw ? null : text;
    const changed =
      raw !== this.store.get(codeAtom) ||
      renderCode !== this.store.get(renderCodeAtom);
    const beginRender = () =>
      flushSync(() => {
        if (changed) {
          this.store.set(lifelineReadyAtom, []);
          this.store.set(codeAtom, raw);
          this.store.set(renderCodeAtom, renderCode);
        }
        this.store.set(renderRevisionAtom, revision);
      });
    await waitForRenderingReady(this.store, beginRender, revision, changed);
    if (revision === this.revision) {
      this._lastRenderingCostMilliseconds = performance.now() - start;
    }
  }

  private calculateDebounceMilliseconds(): number {
    return Math.min(this._lastRenderingCostMilliseconds, 2000);
  }

  get code(): string | undefined {
    return this._code;
  }

  get theme(): string | undefined {
    return this._theme;
  }

  async parse(codeOrText: string): Promise<ParseResult> {
    try {
      Parser.ErrorDetails.length = 0;
      const root = Parser.RootContext(codeOrText);
      const errorDetails = Parser.ErrorDetails.splice(0);
      return { pass: root !== null && errorDetails.length === 0, errorDetails };
    } catch {
      return { pass: false, errorDetails: [] };
    }
  }

  /** The document's raw outer-canvas colour, refreshed on every call. */
  getSurface(): RenderSurface {
    const canvas = this.el.querySelector<HTMLElement>(".bg-skin-canvas");
    const computed = canvas && getComputedStyle(canvas).backgroundColor;
    if (computed) return { backgroundColor: computed };
    // CSS variables are not resolved by test DOM implementations; read the
    // authored inline palette while preserving the browser's computed path.
    const authored = canvas?.style.getPropertyValue("--color-bg-canvas");
    const parsed = authored && colorString.get.rgb(authored);
    return {
      backgroundColor: parsed
        ? parsed[3] === 1
          ? `rgb(${parsed[0]}, ${parsed[1]}, ${parsed[2]})`
          : `rgba(${parsed[0]}, ${parsed[1]}, ${parsed[2]}, ${parsed[3]})`
        : "rgba(0, 0, 0, 0)",
    };
  }

  private get exportElement() {
    return (
      this.el.querySelector<HTMLElement>(
        ".bg-skin-canvas, .sequence-diagram",
      ) ?? this.el
    );
  }

  async getPng(options?: ExportOptions): Promise<string> {
    return (await exportCanvas(this.exportElement, options)).toDataURL(
      "image/png",
    );
  }

  async getSvg(options?: ExportOptions): Promise<string> {
    return exportSvg(this.exportElement, options);
  }
}
