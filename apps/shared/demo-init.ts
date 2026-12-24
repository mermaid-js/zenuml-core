import ZenUml, { setDiagramFontUrl } from "@/core";
import { demoConfig, type DemoConfigOptions } from "./config";

// The demo site serves the theme-neon face from public/fonts/; library
// consumers point this at @zenuml/core/fonts/MS-Sans-Serif.ttf instead.
setDiagramFontUrl(
  import.meta.env.VITE_DIAGRAM_FONT_URL ??
    `${import.meta.env.BASE_URL}fonts/MS Sans Serif.ttf`,
  "MS Sans Serif",
);

/** Shared by the demo entry points (main.tsx, main.ts); `options.theme` is the page's fallback theme. */
export function initZenUml(
  element: HTMLElement,
  options: Pick<DemoConfigOptions, "theme"> = {},
) {
  const zenUml = new ZenUml(element);

  Object.assign(window, { ZENUML_VERSION: ZenUml.version, zenUml });

  const originalRender = zenUml.render.bind(zenUml);
  zenUml.render = (content: string, config = {}) => {
    return originalRender(
      content,
      demoConfig({ ...options, overrides: config }),
    ).then((r) => {
      console.log("ZenUML Core Version:", ZenUml.version);
      return r;
    });
  };

  return zenUml;
}
