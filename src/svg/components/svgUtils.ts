/**
 * Shared SVG rendering utilities for XML-safe string escaping
 * and CSS-to-SVG style conversion.
 */

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function styleToAttr(style: Record<string, string>): string {
  return Object.entries(style)
    .map(([k, v]) => `${esc(k)}: ${esc(v)}`)
    .join("; ");
}

/** The open head used by the thin creation and return lines. */
export function renderOpenHead(
  x: number,
  y: number,
  rtl: boolean,
  className: string,
) {
  const dir = rtl ? -1 : 1;
  const tail = x - dir * 5.15;
  return `<polyline points="${tail},${y - 3.25} ${x},${y} ${tail},${y + 3.25}" transform="translate(${dir} 0)" fill="none" stroke-linecap="round" class="${className}"/>`;
}
