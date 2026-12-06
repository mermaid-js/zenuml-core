// One semantic role owns both its CSS utility name and its fallback chain.
const role = (group, name, chain) => [group, name, chain];
const variable = (name, fallback) => `var(--${name}, ${fallback})`;
const text = (name, fallback) =>
  role("textColor", name, variable("color-text-" + name, fallback));
const border = (name, fallback) =>
  role("borderColor", name, variable("color-border-" + name, fallback));
const bg = (name, fallback) =>
  role("backgroundColor", name, variable("color-bg-" + name, fallback));
const opacity = (name, fallback) =>
  role("opacity", "skin-" + name, variable("opacity-" + name, fallback));

const baseText = variable("color-text-base", "#000");
const messageText = text("message", baseText);
const baseBorder = variable("color-border-base", "#000");
const frameBorder = border("frame", baseBorder);
const baseBg = variable(
  "color-bg-base",
  variable("color-backup-white", "#ffffff"),
);
const frameBg = bg("frame", baseBg);
const participantBg = bg("participant", frameBg[2]);
const numberText = text("number", "#6b7280");

const skin = {
  frameBorder,
  frameBg,
  titleText: text("title", messageText[2]),
  participantBg,
  participantBorder: border("participant", frameBorder[2]),
  lifeline: role("backgroundColor", "lifeline", baseBorder),
  participantText: text("participant", messageText[2]),
  messageArrow: role(
    "textColor",
    "message-arrow",
    variable("color-message-arrow", frameBorder[2]),
  ),
  messageText,
  occurrenceBg: bg("occurrence", participantBg[2]),
  occurrenceBorder: border("occurrence", frameBorder[2]),
  fragmentBorder: border("fragment", frameBorder[2]),
  fragmentHeaderBg: bg("fragment-header", frameBg[2]),
  fragmentHeaderText: text(
    "fragment-header",
    variable("color-text-message", "#000"),
  ),
  fragmentText: text("fragment", variable("color-text-message", "#000")),
  guardOpacity: opacity("guard", "0.65"),
  fragmentSeparator: border("fragment-separator", "#e5e7eb"),
  commentText: text("comment", variable("color-text-secondary", baseText)),
  commentOpacity: opacity("comment", "0.5"),
  groupOutline: border("group", "#666"),
  dividerLine: border("divider", "#aaaa33"),
  dividerBg: bg("divider", "#fff5ad"),
  dividerText: text("divider", "#333"),
  numberText,
  fragmentNumberText: text("fragment-number", numberText[2]),
  numberBg: bg("number", "rgb(107 114 128 / 0.1)"),
  guardText: text("guard", numberText[2]),
};

function skinFor(group) {
  return Object.fromEntries(
    Object.values(skin)
      .filter((slot) => slot[0] === group)
      .map(([, name, value]) => [name, value]),
  );
}

function resolveRole(chain, vars) {
  const varCall = /^var\((--[a-z-]+),\s*(.+)\)$/.exec(chain);
  return varCall ? (vars[varCall[1]] ?? resolveRole(varCall[2], vars)) : chain;
}

export { skin, skinFor, resolveRole };
