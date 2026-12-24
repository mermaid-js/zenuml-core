import { getStyle } from "@/utils/messageStyling";
import { BUILTIN_EMOJIS } from "./builtinEmojis";

let knownEmojis = new Set(Object.keys(BUILTIN_EMOJIS));

export function setKnownEmojis(names: Iterable<string>) {
  knownEmojis = new Set(names);
}

export function resolveBracketContent(raw: string) {
  const classNames: string[] = [];
  const style: Record<string, string> = {};
  const emojis: string[] = [];
  for (const part of raw.split(",")) {
    const token = part.trim();
    if (!token) continue;
    const explicit = /^:(.+):$/.exec(token);
    const name = explicit ? explicit[1] : token;
    classNames.push(name);
    if (explicit) {
      emojis.push(name);
      continue;
    }

    // A style name wins over an emoji unless the shortcode uses colons.
    const { textStyle } = getStyle([name]);
    if (Object.keys(textStyle).length) Object.assign(style, textStyle);
    else if (!name.includes("-") && knownEmojis.has(name)) emojis.push(name);
  }
  return { classNames, style, emojis };
}

export function resolveEmojiInText(text: string): string {
  return text.replace(/\[([^\]]+)\]/g, (match, content) => {
    const { emojis } = resolveBracketContent(content);
    return emojis.length ? emojis.map(getEmojiUnicode).join("") : match;
  });
}

export function getEmojiUnicode(shortcode: string): string {
  return BUILTIN_EMOJIS[shortcode] || shortcode;
}
