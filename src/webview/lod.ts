// Level of detail by zoom (research R5; the 6 px threshold is a plan assumption, R16): texts
// smaller than this are not drawn; nodes and edges are always drawn.
export const MIN_TEXT_PX = 6;

export function drawnSize(basePx: number, zoom: number): number {
  return basePx * zoom;
}

export function textVisible(basePx: number, zoom: number): boolean {
  return drawnSize(basePx, zoom) >= MIN_TEXT_PX - 1e-9;
}
