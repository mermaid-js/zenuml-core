import { describe, expect, test } from "bun:test";
import { PNG } from "pngjs";
import { apcaLuminance } from "../../../scripts/color/apca.mjs";
import {
  decodePng,
  measureScreenshot,
} from "../../../scripts/theme-contrast/measure.mjs";
import { measureInPool } from "../../../scripts/theme-contrast/measure-pool.mjs";
import { Screenshot, measure } from "../../../scripts/theme-contrast/sample.mjs";

/** A 120x80 dark page with a lighter box, a light rule and a text-like mark. */
function screenshot(): Buffer {
  const png = new PNG({ width: 120, height: 80 });
  const paint = (x0: number, y0: number, w: number, h: number, rgb: number[]) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * png.width + x) * 4;
        png.data[i] = rgb[0];
        png.data[i + 1] = rgb[1];
        png.data[i + 2] = rgb[2];
        png.data[i + 3] = 255;
      }
    }
  };
  paint(0, 0, 120, 80, [17, 24, 39]);
  paint(20, 20, 40, 30, [55, 65, 81]);
  paint(70, 40, 40, 1, [229, 231, 235]);
  paint(26, 30, 12, 6, [243, 244, 246]);
  return PNG.sync.write(png);
}

const walked = {
  surfaces: { frame: "rgb(17, 24, 39)" },
  items: [
    { kind: "meta", note: "not measured" },
    {
      kind: "text",
      role: "message",
      color: "rgb(243, 244, 246)",
      rect: { x: 24, y: 28, w: 16, h: 10 },
      text: "hi",
    },
    {
      kind: "line",
      role: "separator",
      edge: "row",
      color: "rgb(229, 231, 235)",
      rect: { x: 70, y: 40, w: 40, h: 1 },
    },
    {
      kind: "fill",
      role: "occurrence",
      color: "rgb(55, 65, 81)",
      rect: { x: 20, y: 20, w: 40, h: 30 },
    },
  ],
};

describe("theme contrast measuring", () => {
  test("the luminance table returns what the formula returns", () => {
    const formula = ([r, g, b]: number[]) =>
      0.2126729 * Math.pow(r / 255, 2.4) +
      0.7151522 * Math.pow(g / 255, 2.4) +
      0.072175 * Math.pow(b / 255, 2.4);
    for (let c = 0; c <= 255; c++) {
      expect(apcaLuminance([c, 255 - c, (c * 7) % 256])).toBe(
        formula([c, 255 - c, (c * 7) % 256]),
      );
    }
    // A composited colour is not an integer: it is computed, not looked up.
    expect(apcaLuminance([12.5, 200.25, 0.75])).toBe(
      formula([12.5, 200.25, 0.75]),
    );
  });

  test("decodePng returns the pixels pngjs returns", async () => {
    const buf = screenshot();
    const expected = PNG.sync.read(buf);
    const decoded = await decodePng(buf);
    expect(decoded.width).toBe(expected.width);
    expect(decoded.height).toBe(expected.height);
    expect(Buffer.compare(Buffer.from(decoded.data), expected.data)).toBe(0);
  });

  test("a worker measures what the main thread measures", async () => {
    const buf = screenshot();
    const shot = new Screenshot(PNG.sync.read(buf), 1);
    const surfaces = { frame: "#111827" };
    const inline = walked.items.map((it) => measure(shot, it, surfaces));

    const direct = await measureScreenshot(buf, 1, walked);
    expect(direct.surfaces).toEqual(surfaces);
    expect(direct.items).toEqual(inline);

    const pooled = await measureInPool(buf, 1, walked);
    expect(pooled).toEqual(direct);

    // The marks are measured, not skipped: light on dark is a negative Lc.
    const [meta, text, line, fill] = pooled.items;
    expect(meta).toEqual(walked.items[0]);
    expect(text.bg).toBe("#374151");
    expect(text.lc).toBeLessThan(-60);
    expect(line.bg).toBe("#111827");
    expect(line.lc).toBeLessThan(-75);
    expect(fill.bg).toBe("#111827");
  });

  test("a worker reports a failure to the caller", async () => {
    const notAPng = Buffer.from("not a png");
    await expect(measureInPool(notAPng, 1, walked)).rejects.toThrow();
  });
});
