// From a full-page screenshot and the walked items to measured items: decode
// the PNG, resolve the surface colours, measure every item. No browser here,
// so the same code runs on the main thread or in measure-worker.mjs.

import { PNG } from "pngjs";
import { Screenshot, measure } from "./sample.mjs";
import { composite, parseColorAlpha, toHex } from "../color/srgb.mjs";

let sharpModule;
async function loadSharp() {
  if (sharpModule === undefined) {
    try {
      sharpModule = (await import("sharp")).default;
    } catch {
      sharpModule = null; // no native binary for this platform: pngjs decodes
    }
  }
  return sharpModule;
}

/**
 * Decode a screenshot to { width, height, data } with 8-bit RGBA `data`, the
 * shape `Screenshot` reads. sharp decodes natively and off the JS thread, 3 to
 * 4 times faster than pngjs, to the same bytes (PNG is lossless, and neither
 * applies a colour transform to Chromium's untagged 8-bit screenshots). pngjs
 * remains the fallback, and decodes anything sharp does not return as 8-bit
 * RGBA.
 */
export async function decodePng(buf) {
  const sharp = await loadSharp();
  if (sharp) {
    try {
      const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (info.channels === 4 && data.length === info.width * info.height * 4) {
        return { width: info.width, height: info.height, data };
      }
    } catch {
      /* fall through to pngjs */
    }
  }
  return PNG.sync.read(Buffer.from(buf));
}

/**
 * Surface colours as painted: the frame is the frame; a header or divider
 * box with alpha is composited over the frame.
 */
export function resolveSurfaces(shot, raw, items) {
  const out = {};
  const frame = raw.frame ? toOpaque(raw.frame, null) : null;
  out.frame = frame;
  for (const k of ["occurrence", "header", "dividerBox"]) {
    if (!raw[k]) continue;
    out[k] = toOpaque(raw[k], frame, k === "header" && raw.headerOpacity != null ? Number(raw.headerOpacity) : 1);
  }
  return out;
}

function toOpaque(color, over, extraAlpha = 1) {
  const [r, g, b, a] = parseColorAlpha(color);
  const alpha = a * extraAlpha;
  if (alpha >= 0.999) return toHex([r, g, b]);
  if (!over) return null;
  return toHex(composite([r, g, b, alpha], over));
}

/** Measure every walked item against the screenshot `buf` taken at `dpr`. */
export async function measureScreenshot(buf, dpr, walked) {
  const shot = new Screenshot(await decodePng(buf), dpr);
  const surfaces = resolveSurfaces(shot, walked.surfaces, walked.items);
  const items = walked.items.map((it) => measure(shot, it, surfaces));
  return { items, surfaces };
}
