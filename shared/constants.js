// Standard 12ft x 6ft snooker playing surface scaled to a 2:1 coordinate grid.
export const TABLE_W = 1200;
export const TABLE_H = 600;
export const RAIL_W = 54;
export const CANVAS_W = TABLE_W + RAIL_W * 2;
export const CANVAS_H = TABLE_H + RAIL_W * 2;

export const BALL_R = 11.5;
export const BAULK_X = 250;
export const D_RADIUS = 98;
export const D_CENTER = { x: BAULK_X, y: TABLE_H / 2 };

export const CORNER_OPEN = 32;
export const MIDDLE_OPEN = 25;
export const KNUCKLE_R = 5;

export const POCKETS = [
  { id: 'tl', x: -8, y: -8, r: 23, drawX: -1, drawY: -1, drawR: 22, kind: 'corner' },
  { id: 'tr', x: TABLE_W + 8, y: -8, r: 23, drawX: TABLE_W + 1, drawY: -1, drawR: 22, kind: 'corner' },
  { id: 'bl', x: -8, y: TABLE_H + 8, r: 23, drawX: -1, drawY: TABLE_H + 1, drawR: 22, kind: 'corner' },
  { id: 'br', x: TABLE_W + 8, y: TABLE_H + 8, r: 23, drawX: TABLE_W + 1, drawY: TABLE_H + 1, drawR: 22, kind: 'corner' },
  { id: 'tm', x: TABLE_W / 2, y: -14, r: 19, drawX: TABLE_W / 2, drawY: -7, drawR: 20, kind: 'middle' },
  { id: 'bm', x: TABLE_W / 2, y: TABLE_H + 14, r: 19, drawX: TABLE_W / 2, drawY: TABLE_H + 7, drawR: 20, kind: 'middle' }
];

// Knuckle circles sit tangent to the cushion lines so pocket jaws rebound cleanly.
export const KNUCKLES = [
  { x: CORNER_OPEN, y: -KNUCKLE_R, r: KNUCKLE_R },
  { x: TABLE_W / 2 - MIDDLE_OPEN, y: -KNUCKLE_R, r: KNUCKLE_R },
  { x: TABLE_W / 2 + MIDDLE_OPEN, y: -KNUCKLE_R, r: KNUCKLE_R },
  { x: TABLE_W - CORNER_OPEN, y: -KNUCKLE_R, r: KNUCKLE_R },

  { x: CORNER_OPEN, y: TABLE_H + KNUCKLE_R, r: KNUCKLE_R },
  { x: TABLE_W / 2 - MIDDLE_OPEN, y: TABLE_H + KNUCKLE_R, r: KNUCKLE_R },
  { x: TABLE_W / 2 + MIDDLE_OPEN, y: TABLE_H + KNUCKLE_R, r: KNUCKLE_R },
  { x: TABLE_W - CORNER_OPEN, y: TABLE_H + KNUCKLE_R, r: KNUCKLE_R },

  { x: -KNUCKLE_R, y: CORNER_OPEN, r: KNUCKLE_R },
  { x: -KNUCKLE_R, y: TABLE_H - CORNER_OPEN, r: KNUCKLE_R },
  { x: TABLE_W + KNUCKLE_R, y: CORNER_OPEN, r: KNUCKLE_R },
  { x: TABLE_W + KNUCKLE_R, y: TABLE_H - CORNER_OPEN, r: KNUCKLE_R }
];

export const COLOR_SPECS = {
  yellow: { id: 'yellow', label: 'Yellow', value: 2, hex: '#DFB624', spot: { x: BAULK_X, y: TABLE_H / 2 + D_RADIUS } },
  green: { id: 'green', label: 'Green', value: 3, hex: '#1B8C4B', spot: { x: BAULK_X, y: TABLE_H / 2 - D_RADIUS } },
  brown: { id: 'brown', label: 'Brown', value: 4, hex: '#824C27', spot: { x: BAULK_X, y: TABLE_H / 2 } },
  blue: { id: 'blue', label: 'Blue', value: 5, hex: '#1F67C2', spot: { x: TABLE_W / 2, y: TABLE_H / 2 } },
  pink: { id: 'pink', label: 'Pink', value: 6, hex: '#E37E9D', spot: { x: 900, y: TABLE_H / 2 } },
  black: { id: 'black', label: 'Black', value: 7, hex: '#1E2226', spot: { x: 1092, y: TABLE_H / 2 } }
};

export const RED_HEX = '#BE2229';
export const CUE_HEX = '#F7F3EA';

export const CLEARANCE_ORDER = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
export const RESPOT_ORDER = ['black', 'pink', 'blue', 'brown', 'green', 'yellow'];

export const MAX_SHOT_SPEED = 1580;
export const MIN_SHOT_SPEED = 95;
export const PHYSICS_DT = 1 / 120;
export const STOP_SPEED = 4.5;
