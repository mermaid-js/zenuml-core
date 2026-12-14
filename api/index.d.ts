interface ErrorDetail {
    /** 1-based line of the offending token. */
    line: number;
    /** 0-based column of the offending token. */
    column: number;
    msg: string;
}
interface ParseResult {
    pass: boolean;
    errorDetails: ErrorDetail[];
}

/**
 * SVG theme palettes.
 *
 * The DOM renderer themes itself with CSS custom properties defined per theme
 * class in src/assets/tailwind.css. The SVG renderer emits a self-contained
 * <style> block instead, so it needs the same colours as plain literals. This
 * module holds one palette per supported theme and builds that style block.
 *
 * Both backends consume the same theme tokens and fallback chains.
 */
/** Theme names renderToSvg accepts. */
type SvgTheme = "theme-default" | "theme-mermaid" | "theme-clean-light" | "theme-dark" | "theme-clean-dark" | "theme-darcula" | "theme-neon" | "theme-blue" | "theme-black-white" | "theme-star-uml" | "blue-river" | "theme-blue-river" | "theme-ws-blue" | "theme-ws-black-white" | "theme-ws-star-uml";
interface SvgPalette {
    /** Outer frame rule and the header separator line. */
    frameBorder: string;
    /** Frame interior, header strip and group-title backdrop. */
    frameBg: string;
    /** Diagram title text. */
    titleText: string;
    titleBg?: string;
    participantBg: string;
    /** Participant box outline and icon stroke. */
    participantBorder: string;
    /** Lifeline (the DOM draws it from --color-border-base). */
    lifeline: string;
    /** Participant label, icon colour and group title text. */
    participantText: string;
    /** Message line, arrow head and return line. */
    messageArrow: string;
    /** Message label and return label/icon. */
    messageText: string;
    occurrenceBg: string;
    occurrenceBorder: string;
    fragmentBorder: string;
    fragmentHeaderBg: string;
    fragmentHeaderRule?: string;
    /** `.fragment-header` fill-opacity — 0.498 when the CSS colour carries alpha. */
    fragmentHeaderOpacity: string;
    /** Fragment label inside the header band. */
    fragmentHeaderText: string;
    /** Fragment condition, guard keyword row and section label. */
    fragmentText: string;
    /** Opacity of the condition text and the catch/finally sections. */
    guardOpacity: string;
    fragmentSeparator: string;
    commentText: string;
    commentOpacity: string;
    /** Dashed outline around a participant group. */
    groupOutline: string;
    /** Divider rule lines and the note box border. */
    dividerLine: string;
    dividerBg: string;
    dividerText: string;
    /** Sequence-number badge text; the badge fill is the same colour at `numberBgOpacity`. */
    numberText: string;
    /** A fragment's number sits in the header band. */
    fragmentNumberText: string;
    numberBg: string;
    numberBgOpacity: string;
    /** Guard keyword (`if`, `else`, `while`) in fragment sections. */
    guardText: string;
    fontFamily: string;
}

/** Optional semantic colour overrides shared by the HTML and native SVG renderers. */
interface DiagramPalette extends Partial<Omit<SvgPalette, "fontFamily" | "fragmentHeaderOpacity" | "numberBgOpacity">> {
    canvasBg?: string;
}
/** Raw outer-canvas paint. Transparent unless an author supplies canvasBg/CSS. */
interface RenderSurface {
    backgroundColor: string;
}

interface RenderOptions {
    /** Theme name; see src/svg/themes.ts. Unknown names fall back to theme-default. */
    theme?: SvgTheme;
    /** Semantic document colours; supplied slots override the selected theme. */
    palette?: DiagramPalette;
    /** Optional opaque colour painted underneath the outer canvas once. */
    backingColor?: string;
    /** Show sequence references and their badges; defaults to true. */
    enableNumbering?: boolean;
    /**
     * Draw no title band when the diagram has no title: the content starts
     * right under the frame's top border. Off by default, which keeps the band.
     */
    omitEmptyTitleBand?: boolean;
}
interface RenderResult {
    svg: string;
    /** Raw outer-canvas paint, excluding the optional export backing. */
    surface: RenderSurface;
    /** Inner SVG content (defs + g) for embedding into an existing SVG container */
    innerSvg: string;
    width: number;
    height: number;
    viewBox: string;
}
declare function renderToSvg(code: string, options?: RenderOptions): RenderResult;

/**
 * Load the participant icons a diagram uses that are not built in, so that a
 * following synchronous renderToSvg() can draw them. Await it before
 * renderToSvg(), like ensureDiagramFontsLoaded(). Every `@Name` annotation in
 * the code is tried; names that are not icons (e.g. `@return`) are ignored.
 * Never rejects.
 */
declare function ensureDiagramIconsLoaded(code: string): Promise<void>;

/** Font families whose file URL can be set with {@link setDiagramFontUrl}. */
type DiagramFontFamily = "IBM Plex Sans" | "MS Sans Serif";
/**
 * Set the URL the browser renderer loads a diagram font from, instead of its
 * default. Call before rendering. Use it when the page's Content-Security-Policy
 * refuses `data:` fonts (e.g. Atlassian Forge Custom UI), with the font file
 * this package ships, served from an origin the policy allows:
 *
 * ```ts
 * import fontUrl from "@zenuml/core/fonts/IBMPlexSans-Regular-Latin1.woff2?url";
 * setDiagramFontUrl(fontUrl);
 * ```
 *
 * `family` defaults to "IBM Plex Sans", which otherwise loads from an embedded
 * `data:` URI. "MS Sans Serif" is the theme-neon face
 * (`@zenuml/core/fonts/MS-Sans-Serif.ttf`); it is only loaded when set.
 * Pass `null` to return to the default. Changing the URL makes the next render
 * load the font again, so a refused load can be retried with another URL.
 */
declare function setDiagramFontUrl(url: string | null, family?: DiagramFontFamily): void;
/**
 * Make the diagram typefaces available to text measurement and rendering in a
 * browser. Await this before the first render or renderToSvg(): canvas
 * measureText silently measures a fallback font while a web font is not loaded,
 * which would lay the diagram out for the wrong glyph widths. ZenUml.render()
 * awaits it itself.
 *
 * Never rejects: if the page refuses a font, diagrams render with the
 * fallback fonts. No-op outside a browser; the CLI registers the font with its
 * own canvas.
 */
declare function ensureDiagramFontsLoaded(): Promise<void>;
/**
 * The IBM Plex Sans `@font-face` rule with the font embedded as a `data:` URI,
 * for rasterising the rendered DOM (e.g. html-to-image's `fontEmbedCSS`
 * option). The DOM is drawn as an SVG image, and an SVG image can only use
 * fonts embedded in it — and html-to-image does not see faces registered with
 * the FontFace API, which is how this package registers them.
 *
 * The rule is returned whatever URL {@link setDiagramFontUrl} configured: a
 * data: URI inside an SVG image is not subject to the page's font-src, so this
 * also works on pages whose policy refused the embedded font for the document.
 */
declare function getDiagramFontFaceCss(): Promise<string | undefined>;

interface ExportOptions {
    /** Opaque colour painted behind the diagram once. Omit to preserve alpha. */
    backingColor?: string;
}

/**
 * Omitted options may keep a stored value or reset it. In particular, theme
 * and palette keep their previous values, but passing palette: undefined
 * explicitly clears the palette. Scope, mode, and sticky offset reset.
 * Editing flags keep their previous values and apply after the debounce.
 */
interface Config {
    theme?: string;
    palette?: DiagramPalette;
    enableScopedTheming?: boolean;
    onThemeChange?: (data: {
        theme: string;
        scoped?: boolean;
    }) => void;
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
declare class ZenUml {
    static readonly version: string;
    static readonly default: typeof ZenUml;
    /** See {@link setDiagramFontUrl}; also reachable from the UMD global. */
    static readonly setDiagramFontUrl: typeof setDiagramFontUrl;
    constructor(el: HTMLElement | string, naked?: boolean, initial?: Pick<Config, "theme" | "palette">);
    render(code: string | undefined, config: Config | undefined): Promise<ZenUml>;
    get code(): string | undefined;
    get theme(): string | undefined;
    parse(codeOrText: string): Promise<ParseResult>;
    /** The document's raw outer-canvas colour, refreshed on every call. */
    getSurface(): RenderSurface;
    getPng(options?: ExportOptions): Promise<string>;
    getSvg(options?: ExportOptions): Promise<string>;
}

export { ZenUml as default, ensureDiagramFontsLoaded, ensureDiagramIconsLoaded, getDiagramFontFaceCss, renderToSvg, setDiagramFontUrl };
export type { Config, DiagramFontFamily, DiagramPalette, ErrorDetail, ExportOptions, ParseResult, RenderOptions, RenderResult, RenderSurface, SvgTheme };
