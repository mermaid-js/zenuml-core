export const PLAIN_PARTICIPANT_ID = /^[\p{L}_][\p{L}\p{Nd}_]*$/u;

export const quoteName = (name: string) => `"${name.replace(/"/g, "")}"`;

export const spellName = (name: string, quoted = false) =>
  !quoted && PLAIN_PARTICIPANT_ID.test(name) ? name : quoteName(name);

export type ParticipantDeclaration = {
  name: string;
  type?: string;
  stereotype?: string;
  emoji?: string;
  width?: string;
  label?: string;
  color?: string;
};

/** Compose declaration syntax. Values already have their intended DSL spelling. */
export function printParticipantDeclaration({
  name,
  type,
  stereotype,
  emoji,
  width,
  label,
  color,
}: ParticipantDeclaration): string {
  const prefix = [
    type && `@${type}`,
    stereotype && `<<${stereotype}>>`,
    emoji && `[${emoji}]`,
  ];
  const suffix = [width, label && `as ${label}`, color];
  return [...prefix.filter(Boolean), name, ...suffix.filter(Boolean)].join(" ");
}
