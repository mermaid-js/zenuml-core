const { rules } = require("./src/assets/themeTokens.js");
const { skinFor } = require("./src/assets/themeRoles.js");

// Keep the special ANZ header rule next to its palette in base-layer order.
const palettes = {
  sky: {
    "bg-frame": "#ffffff",
    "border-frame": "#cccccc",
    "bg-title": "#dedede",
    "text-title": "#032c72",
    "bg-participant": "#dedede",
    "text-participant": "#032c72",
    "border-participant": "#032c72",
    "text-message": "#032c72",
    "message-arrow": "#032c72",
    "text-comment": "#666666",
    "bg-fragment-header": "#f0f0f0",
    "text-fragment": "#032c72",
    "border-fragment": "#032c72",
    "bg-occurrence": "#dedede",
    "border-occurrence": "#555555",
    "text-link": "#a6d2ff",
    "text-control": "#a6d2ff",
  },
  "idle-afternoon": {
    "bg-frame": "#d8dad9",
    "border-frame": "#324939",
    "bg-title": "#d8dad9",
    "text-title": "#182e27",
    "bg-participant": "#f3f5f7",
    "text-participant": "#182e27",
    "border-participant": "#182e27",
    "text-message": "#030809",
    "message-arrow": "#324939",
    "text-comment": "#030809",
    "bg-fragment-header": "#f0f0f0",
    "text-fragment": "#182e27",
    "border-fragment": "#344337",
    "bg-occurrence": "#f3f5f7",
    "border-occurrence": "#344337",
    "text-link": "#344337",
    "text-control": "#97a49b",
  },
  coles: {
    "bg-frame": "#ffde00",
    "border-frame": "#ee141f",
    "bg-title": "#ffffff",
    "text-title": "#182e27",
    "bg-participant": "#f3f5f7",
    "text-participant": "#000000",
    "border-participant": "#344337",
    "text-message": "#000000",
    "message-arrow": "#000000",
    "text-comment": "#000000",
    "bg-fragment-header": "#ee141f",
    "text-fragment": "#ffffff",
    "border-fragment": "#ee141f",
    "bg-occurrence": "#f3f5f7",
    "border-occurrence": "#344337",
    "text-link": "#344337",
    "text-control": "#97a49b",
  },
  woolworths: {
    "bg-frame": "#e6eaf0",
    "border-frame": "#049e50",
    "bg-title": "#ffffff",
    "text-title": "#12522f",
    "bg-participant": "#aacd6a",
    "text-participant": "#000000",
    "border-participant": "#344337",
    "text-message": "#12522f",
    "message-arrow": "#049e50",
    "text-comment": "#000000",
    "bg-fragment-header": "#aacd6a",
    "text-fragment": "#12522f",
    "border-fragment": "#049e50",
    "bg-occurrence": "#aacd6a",
    "border-occurrence": "#344337",
    "text-link": "#344337",
    "text-control": "#335c80",
  },
  anz: {
    "bg-frame": "#ffffff",
    "border-frame": "#089fd8",
    "bg-title": "#ffffff",
    "text-title": "#006e9c",
    "bg-participant": "#fcfdfd",
    "text-participant": "#00abd8",
    "border-participant": "#00abd8",
    "text-message": "#42a4e0",
    "message-arrow": "#089fd8",
    "text-comment": "#000000",
    "bg-fragment-header": "#42a4e0",
    "text-fragment": "#006e9c",
    "border-fragment": "#089fd8",
    "bg-occurrence": "#fcfdfd",
    "border-occurrence": "#006e9c",
    "text-link": "#c9d8e7",
    "text-control": "#335c80",
  },
  ".theme-anz .fragment .header": { color: "white" },
  nab: {
    "bg-frame": "#f2f4f6",
    "text-base": "#ffffff",
    "outline-primary": "#666",
    "bg-participant": "#c30000",
    "text-participant": "#ffffff",
    "border-participant": "#c30000",
    "text-message": "#c30000",
    "bg-fragment-header": "#c30000",
    "text-fragment-header": "#ffffff",
  },
  google: {
    "red-google": "#db4437",
    "blue-google": "#4285f4",
    "green-google": "#0f9d58",
    "yellow-google": "#f4b400",
    white: "#ffffff",
    "bg-frame": "#f2f4f6",
    "border-frame": "#4285f4",
    "bg-title": "#4285f4",
    "text-title": "#ffffff",
    "bg-participant": "#db4437",
    "text-participant": "#ffffff",
    "border-participant": "#4285f4",
    "text-message": "#db4437",
    "message-arrow": "#db4437",
    "text-comment": "#000000",
    "bg-fragment-header": "#0f9d58",
    "text-fragment": "#ffffff",
    "border-fragment": "#4285f4",
    "bg-occurrence": "#f4b400",
    "border-occurrence": "#4285f4",
    "text-note": "#000000",
  },
  creately: {
    "bg-base": "#ffffff",
    "text-base": "#222",
    "border-base": "#666",
    "bg-frame": "#f6f0de",
    "border-frame": "#d3c6a6",
    "bg-title": "#f6f0de",
    "text-title": "#333333",
    "bg-participant": "#333333",
    "text-participant": "#ffffff",
    "border-participant": "#222222",
    "text-message": "#333333",
    "message-arrow": "#333333",
    "text-comment": "#333333",
    "bg-fragment-header": "#f6f0de",
    "text-fragment": "#333333",
    "border-fragment": "#333333",
    "bg-occurrence": "#f2c464",
    "border-occurrence": "#e6b800",
    "text-note": "#333333",
  },
  purple: {
    "bg-base": "#ffffff",
    "text-base": "#666666",
    "border-base": "#dddddd",
    "backup-white": "#ffffff",
    "bg-frame": "#fafafa",
    "border-frame": "#dddddd",
    "bg-title": "#fafafa",
    "text-title": "#666666",
    "bg-participant": "#e9e1f0",
    "text-participant": "#8254ac",
    "border-participant": "#8153ad",
    "shadow-participant": "0px 2px 4px #00000014",
    "text-message": "#666666",
    "message-arrow": "#8254ac",
    "text-comment": "#999999",
    "bg-fragment-header": "#e9e1f0",
    "text-fragment": "#8254ac",
    "border-fragment": "#8153ad",
    "bg-occurrence": "#e9e1f0",
    "border-occurrence": "#8153ad",
    "shadow-occurrence": "0px 1px 3px #0000000d",
    "text-note": "#666666",
    "bg-note": "#fff9c4",
    "border-note": "#fff176",
    error: "#ef5350",
    warning: "#ff9800",
    info: "#e9e1f0",
  },
};

const legacyRules = Object.fromEntries(
  Object.entries(palettes).map(([name, palette]) =>
    name.startsWith(".")
      ? [name, palette]
      : [
          ".theme-" + name,
          Object.fromEntries(
            Object.entries(palette).map(([role, value]) => [
              "--color-" + role,
              value,
            ]),
          ),
        ],
  ),
);

// Chrome utilities publish stable class names through the scoped stylesheet.
const chrome = (tokens, prefix, aliases = {}) =>
  Object.fromEntries(
    tokens.map((name) => [
      "zu-" + name,
      `var(--zu-${prefix}${aliases[name] ?? name})`,
    ]),
  );

module.exports = {
  important: ".zenuml",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  // Do not treat the TypeScript negation `!fragment` as a class name.
  blocklist: ["!fragment"],
  safelist: [
    // Keep the published utility after its last in-tree use moved.
    "shrink",
    // Generated only because the Workbench page, once scanned, has the word
    // "resize"; listed so the published CSS keeps it. No library code uses it.
    "resize",
    // add classes from tailwind.css
    "theme-default",
    "theme-mermaid",
    "theme-darcula",
    "theme-dark",
    "theme-clean-dark",
    "theme-clean-light",
    "theme-neon",
    "theme-sky",
    "theme-idle-afternoon",
    "theme-coles",
    "theme-woolworths",
    "theme-anz",
    "theme-nab",
    "theme-google",
    "theme-creately",
    "theme-purple",
    {
      pattern: /(bg|text|outline)-.*/,
    },
  ],
  theme: {
    extend: {
      colors: {
        skin: {
          frame: "var(--color-bg-frame)", // it will generate from/via/to-skin-frame. see lifeline layer
        },
      },
      textColor: {
        skin: {
          ...skinFor("textColor"),
          "lifeline-group-name":
            "var(--color-text-message, var(--color-text-base, #000))",
          base: "var(--color-text-base)",
          header: "var(--color-text-header)",
          secondary: "var(--color-text-secondary)",
          control:
            "var(--color-text-control, var(--color-text-secondary, var(--color-text-base, #000)))",
          muted: "var(--color-text-muted)",
          hover: "var(--color-text-hover)",
          link: "var(--color-text-link, var(--color-text-secondary, var(--color-text-base, #000)))",
          fill: "var(--color-text-fill)",
          // Sequence number badge text and the guard keyword (`if`, `else`,
          // `while`). Fallbacks are the pre-slot literals (Tailwind gray-500).
          // A fragment's number sits inside its header band, so it can take
          // the band's text colour when a theme sets one.
          // HTTP verbs inside comment code spans (src/components/Cosmetic.scss).
          "http-get": "var(--color-text-http-get, #2f3d89)",
          "http-post": "var(--color-text-http-post, #0d4b3b)",
          "http-delete": "var(--color-text-http-delete, #7e1e23)",
        },
      },
      backgroundColor: {
        skin: {
          ...skinFor("backgroundColor"),
          canvas: "var(--color-bg-canvas, transparent)",
          title:
            "var(--color-bg-title, var(--color-bg-frame, var(--color-bg-base, var(--color-backup-white, #ffffff))))",
          // The lifeline is drawn by LifeLine.tsx as a gradient of
          // --color-border-base; this chain records that so the SVG palette can
          // resolve the same value (src/svg/themes.spec.ts).
          // Divider note box and its rule lines (Divider.tsx keeps the same
          // chains inline, so bracket styles keep their precedence).
          "divider-line": "var(--color-border-divider, #aaaa33)",
          // Sequence number badge (was Tailwind gray-500/10).
          // Comment markdown: code spans and table header (Cosmetic.scss).
          "comment-code": "var(--color-bg-comment-code, #f9f2f4)",
          "comment-table-head": "var(--color-bg-comment-table-head, #e0e0e0)",
          base: "var(--color-bg-base)",
          secondary: "var(--color-bg-secondary)",
          hover: "var(--color-bg-hover)",
          fill: "var(--color-bg-fill)",
        },
      },
      borderColor: {
        primary: "var(--color-border-primary)",
        "zu-line-5": "var(--zu-line-5)",
        "zu-line-10": "var(--zu-line-10)",
        "zu-line-20": "var(--zu-line-20)",
        "zu-line-35": "var(--zu-line-35)",
        skin: {
          ...skinFor("borderColor"),
          "message-arrow":
            "var(--color-message-arrow, var(--color-border-frame,  var(--color-border-base, #000)))", // message arrow line
          base: "var(--color-border-base)",
          secondary: "var(--color-border-secondary)",
          // Dashed outline around a participant group (LifeLineGroup.tsx).
          // Rule between fragment sections and under the fragment header name
          // (was Tailwind's default border colour, gray-200).
          // Rule under the fragment header name; sits on the header band.
          "fragment-header-rule":
            "var(--color-border-fragment-header-rule, var(--color-border-fragment-separator, #e5e7eb))",
          "comment-table": "var(--color-border-comment-table, #cbcbcb)",
        },
      },
      stroke: {
        skin: {
          group: "var(--color-border-group, #666)",
        },
      },
      opacity: {
        ...skinFor("opacity"),
        // Comments and guard text are de-emphasised by opacity in
        // theme-default; a dark theme carries that hierarchy in lightness
        // instead (ADR 0004), so the opacity is a slot.
      },
      outlineColor: {
        skin: {
          primary: "var(--color-outline-primary)",
        },
      },
      gradientColorStops: {
        skin: {
          base: "var(--color-bg-base)",
          secondary: "var(--color-bg-secondary)",
        },
      },
      boxShadow: {
        participant: "var(--color-shadow-participant, 0 0 #0000)",
        occurrence: "var(--color-shadow-occurrence, 0 0 #0000)",
        // --zu-* chrome tokens, declared on .zenuml in src/assets/tailwind.css
        "zu-sm": "var(--zu-shadow-sm)",
        "zu-md": "var(--zu-shadow-md)",
        "zu-pop": "var(--zu-shadow-pop)",
        "zu-pop-ring": "var(--zu-shadow-pop), var(--zu-hairline)",
        "zu-hairline": "var(--zu-hairline)",
        "zu-pop-error":
          "var(--zu-shadow-pop), 0 0 0 1px rgba(220, 38, 38, 0.35)", // zenuml-owned
        "zu-focus": "var(--zu-focus-ring)",
        "zu-focus-selected": "var(--zu-focus-ring), 0 0 0 1px #0ea5e9", // zenuml-owned
        "zu-selected": "0 0 0 1px #0ea5e9", // zenuml-owned, selection ring until P3
      },
      borderRadius: chrome(
        ["xs", "sm", "md", "lg", "panel", "dialog"],
        "radius-",
      ),
      spacing: chrome(
        ["control", "control-nested", "gap-xs", "gap-sm", "gap-md"],
        "",
        {
          control: "h-control",
          "control-nested": "h-control-nested",
        },
      ),
      transitionDuration: chrome(
        ["fast", "snap", "base", "sheet", "slow"],
        "dur-",
      ),
      transitionTimingFunction: chrome(
        ["out", "snap", "overshoot", "spring", "standard"],
        "ease-",
      ),
      ringColor: {
        "zu-ring": "var(--zu-ring-color)",
      },
    },
  },
  corePlugins: {
    preflight: false,
  },
  plugins: [({ addBase }) => addBase({ ...rules, ...legacyRules })],
};
