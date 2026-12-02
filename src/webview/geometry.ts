// Measures of the map at 100 % of zoom (reference mock-up, research R18).

/** Horizontal distance between consecutive commits. */
export const X_STEP = 84.4;
/** Vertical distance between lanes. */
export const LANE_GAP = 71;
/** World position of rank 0 and of lane 0 (leaves room for the labels above the nodes). */
export const MARGIN_X = 90;
export const MARGIN_Y = 100;

export const NODE_RADIUS = 6;
export const TIP_RADIUS = 7;
export const MERGE_RADIUS = 8;
export const EDGE_WIDTH = 2.3;
export const RING_RADIUS = 13;
export const RING_WIDTH = 1.7;
/** Radius of a click that selects a node. */
export const HIT_RADIUS = 15;

export const FONT_PX = 12;
export const LANE_NAME_PX = 15;
export const LABEL_HEIGHT = 19;
export const LABEL_RADIUS = 5;
export const LABEL_PAD_X = 7;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export const worldX = (rank: number): number => MARGIN_X + rank * X_STEP;
export const worldY = (lane: number): number => MARGIN_Y + lane * LANE_GAP;
