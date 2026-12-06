import { describe, expect, it } from "vitest";
import type { ParticipantGeometry } from "../buildParticipantGeometry";
import { buildThemeStyles, resolvePalette } from "../themes";
import { renderParticipant } from "./participant";

const participant: ParticipantGeometry = {
  name: "Alice",
  label: "Alice",
  x: 100,
  y: 20,
  width: 80,
  height: 40,
  isStarter: false,
  showBottom: true,
  labelWidth: undefined,
  type: undefined,
  stereotype: undefined,
  stereotypeWidth: undefined,
  color: undefined,
  emoji: undefined,
  groupId: undefined,
};

const box = (svg: string) => {
  const rect = svg.match(
    /<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" rx="([^"]+)" class="participant-box"/,
  );
  expect(rect).not.toBeNull();
  return rect!.slice(1).map(Number);
};

describe("participant box paint geometry", () => {
  it("uses a 1px stroke at the same outer bounds for top, bottom, and starter boxes", () => {
    const strokeWidth = Number(
      buildThemeStyles(resolvePalette()).match(
        /\.participant-box \{[^}]*stroke-width: ([\d.]+);/,
      )?.[1],
    );
    expect(strokeWidth).toBe(1);

    for (const svg of [
      renderParticipant(participant),
      renderParticipant({ ...participant, isStarter: true }),
    ]) {
      const [x, y, width, height] = box(svg);
      const expectedTop = participant.y;
      expect([x - strokeWidth / 2, y - strokeWidth / 2]).toEqual([
        60,
        expectedTop,
      ]);
      expect([
        x + width + strokeWidth / 2,
        y + height + strokeWidth / 2,
      ]).toEqual([140, expectedTop + 40]);
    }
  });
});

describe("participant row layout", () => {
  // Chromium measurements of the HTML view, relative to the box's left edge
  // (box centre at x 40, or 73.05 for the 146.09px box).
  const iconX = (svg: string) =>
    Number(
      /class="participant-icon" transform="translate\(([\d.]+)/.exec(svg)?.[1],
    );
  const x = (svg: string, cls: string) =>
    Number(new RegExp(`<text x="([\\d.]+)"[^>]*class="${cls}"`).exec(svg)?.[1]);
  const base = { ...participant, x: 40, y: 0 };

  it.each([
    ["stereotype wider than the row", 23.06, 66.54, 13.47, 39.47],
    ["row wider than the stereotype", 29.8, 59.18, 10.09, 36.09],
  ])(
    "centres an emoji row under its stereotype when the %s",
    (_, labelWidth, stereotypeWidth, emojiX, textX) => {
      const svg = renderParticipant({
        ...base,
        label: "N",
        labelWidth,
        stereotype: "s",
        stereotypeWidth,
        emoji: "lock",
      });
      expect(x(svg, "participant-emoji")).toBeCloseTo(emojiX, 1);
      expect(x(svg, "participant-label")).toBeCloseTo(textX, 1);
      expect(x(svg, "stereotype-label")).toBeCloseTo(40, 1);
      expect(svg).toContain('font-size="14" class="participant-emoji"');
    },
  );

  it("places icon, emoji, label and stereotype like the HTML view", () => {
    const svg = renderParticipant({
      ...base,
      x: 73.05,
      width: 146.09,
      label: "LongerName",
      labelWidth: 80.09,
      type: "Actor",
      stereotype: "svc",
      stereotypeWidth: 34.84,
      emoji: "rocket",
    });
    expect(iconX(svg)).toBeCloseTo(4, 1);
    expect(x(svg, "participant-emoji")).toBeCloseTo(32, 1);
    expect(x(svg, "participant-label")).toBeCloseTo(58, 1);
    expect(x(svg, "stereotype-label")).toBeCloseTo(87.05, 1);
  });
});

describe("participant box width with an emoji", () => {
  it("reserves the HTML view's 18px emoji plus 4px margin", async () => {
    const { renderToSvg } = await import("../renderToSvg");
    const geometry = renderToSvg(
      "@Database [lock] AVeryLongParticipantName\nA",
    ).geometry!;
    const p = geometry.participants.find((q) => q.emoji)!;
    expect(p.width - p.labelWidth!).toBeCloseTo(16 + 28 + 22, 5);
  });
});
