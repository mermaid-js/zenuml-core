export const FRAGMENT_PADDING_X = 10;
export const FRAGMENT_MIN_WIDTH = 100;
export const MARGIN = 20;
export const ARROW_HEAD_WIDTH = 10;
export const OCCURRENCE_WIDTH = 15;
export const OCCURRENCE_BAR_SIDE_WIDTH = (OCCURRENCE_WIDTH - 1) / 2; // Width of each side of the occurrence bar

// also used in css `.zenuml .participant { min-width: 88px; }`
export const MIN_PARTICIPANT_WIDTH = 80;
export const PARTICIPANT_HEIGHT = 70;
// Width allocated for the icon column on the left of an iconed participant.
export const PARTICIPANT_ICON_WIDTH = 40;

export const LIFELINE_WIDTH = 1;

/** Where a self-call's label starts, right of the sender's bar. */
export const SELF_CALL_LABEL_INSET = 6;
/** The widest gap a self-call's label may open; a longer label wraps. */
export const MAX_SELF_CALL_GAP = 240;
/** Height each further line adds to a wrapped self-call label. */
export const SELF_CALL_LINE_HEIGHT = 20;

export const PARTICIPANT_TOP_SPACE_FOR_GROUP = 20;
export const OCCURRENCE_EMPTY_HEIGHT = 24;

// Frame header: 24px title row + 4px padding on each side + 1px bottom border.
// The outer frame adds its own 1px top border before the sequence content.
export const FRAME_TAB_CUT = 10;
export const DIAGRAM_HEADER_HEIGHT = 24 + 4 * 2 + 1;
