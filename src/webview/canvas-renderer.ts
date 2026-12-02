// Drawing of the map on a 2D canvas (research R5): lane guides, edges, nodes, labels and the
// selection ring, with culling by viewport and level of detail by zoom.
import type { Line, Ref } from '../shared/types';
import { edgeIntersects, laneRange, viewportBounds, visibleRange } from './culling';
import {
  EDGE_WIDTH,
  FONT_PX,
  LABEL_HEIGHT,
  LABEL_RADIUS,
  LANE_GAP,
  LANE_NAME_PX,
  MERGE_RADIUS,
  NODE_RADIUS,
  RING_RADIUS,
  RING_WIDTH,
  TIP_RADIUS,
  X_STEP,
  worldX,
  worldY,
  type Size,
} from './geometry';
import { commitNote, pillWidth } from './legend';
import { textVisible } from './lod';
import type { MapData } from './state';
import { BAR_FONT_PX, barRanks, barStride, formatBar } from './time-bars';
import type { Palette, UiColors } from './theme';
import type { Viewport } from './viewport';
import { isEdgeVisible, type Visibility } from './visibility';

export interface RenderScene {
  data: MapData | null;
  view: Viewport;
  /** Size of the canvas in CSS pixels. */
  area: Size;
  pixelRatio: number;
  palette: Palette;
  ui: UiColors;
  /** Translation of an English text. */
  t(key: string): string;
  /** Index of the selected commit, or -1. */
  selected: number;
  /** What the hidden branches leave on the map; null shows everything. */
  visibility: Visibility | null;
  /** Phase of the rotating selection ring, in milliseconds; 0 keeps it still. */
  ringTime: number;
}

const LABEL_FONT_PX = 11;
const PILL_STEP = LABEL_HEIGHT + 4;
const LABEL_MARGIN = 3 * X_STEP;
/** How much of its strength the guide and the name of the lane of a hidden branch keep. */
const FADED = 0.3;

function lineColor(scene: RenderScene, line: Line | undefined): string {
  return scene.palette.lines[line?.colorKey ?? 'grey'];
}

function drawGuides(
  ctx: CanvasRenderingContext2D,
  scene: RenderScene,
  data: MapData,
  bounds: { minX: number; maxX: number },
  lanes: [number, number],
): void {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  for (let lane = lanes[0]; lane <= lanes[1]; lane++) {
    // The guide of a shared row is grey; the one of an own lane is the quiet one of the editor.
    const own = data.lanes[lane]?.own ?? false;
    ctx.strokeStyle = own ? scene.ui.guide : scene.palette.tag;
    const faded = scene.visibility?.hiddenLanes.has(lane) ? FADED : 1;
    ctx.globalAlpha = (own ? 0.7 : 0.45) * faded;
    const y = worldY(lane);
    ctx.beginPath();
    ctx.moveTo(bounds.minX, y);
    ctx.lineTo(bounds.maxX, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEdges(ctx: CanvasRenderingContext2D, scene: RenderScene, data: MapData): void {
  const bounds = viewportBounds(scene.view, scene.area);
  const lineWidth = Math.max(EDGE_WIDTH, 1 / scene.view.zoom);
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  for (const edge of data.edges) {
    const child = data.commits[edge.from];
    const parent = data.commits[edge.to];
    if (!child || !parent) continue;
    if (scene.visibility && !isEdgeVisible(scene.visibility, edge)) continue;
    if (!edgeIntersects(bounds, parent.x, parent.lane, child.x, child.lane, LABEL_MARGIN)) continue;

    const x1 = worldX(parent.x);
    const y1 = worldY(parent.lane);
    const x2 = worldX(child.x);
    const y2 = worldY(child.lane);
    if (edge.ghost) {
      // The repeated node of develop is joined to the real commit by a green line.
      ctx.strokeStyle = scene.palette.lines.green;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      continue;
    }
    const reach = Math.min(X_STEP * 0.9, Math.max(0, x2 - x1));

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    if (edge.kind === 'merge') {
      // An integration: along the lane of the merged branch and into the merge node.
      ctx.strokeStyle = scene.palette.merge;
      ctx.setLineDash([6, 4]);
      if (y1 === y2) ctx.lineTo(x2, y2);
      else {
        ctx.lineTo(x2 - reach, y1);
        ctx.bezierCurveTo(x2 - reach / 2, y1, x2 - reach / 2, y2, x2, y2);
      }
    } else {
      // The first parent: the line of the child leaves the parent and then runs along its lane.
      ctx.strokeStyle = lineColor(scene, data.lineOfCommit[edge.from]);
      ctx.setLineDash([]);
      if (y1 === y2) ctx.lineTo(x2, y2);
      else {
        ctx.bezierCurveTo(x1 + reach / 2, y1, x1 + reach / 2, y2, x1 + reach, y2);
        ctx.lineTo(x2, y2);
      }
    }
    ctx.stroke();

    if (edge.kind === 'merge') {
      ctx.setLineDash([]);
      ctx.fillStyle = scene.palette.merge;
      const tipX = x2 - MERGE_RADIUS - 1;
      ctx.beginPath();
      ctx.moveTo(tipX, y2);
      ctx.lineTo(tipX - 8, y2 - 4.5);
      ctx.lineTo(tipX - 8, y2 + 4.5);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.setLineDash([]);
}

function drawNodes(
  ctx: CanvasRenderingContext2D,
  scene: RenderScene,
  data: MapData,
  range: [number, number],
  lanes: [number, number],
): void {
  ctx.lineWidth = EDGE_WIDTH;
  for (let i = range[0]; i < range[1]; i++) {
    const commit = data.commits[i];
    if (!commit || commit.lane < lanes[0] || commit.lane > lanes[1]) continue;
    if (scene.visibility && !scene.visibility.commits[i]) continue;
    const x = worldX(commit.x);
    const y = worldY(commit.lane);
    const color = lineColor(scene, data.lineOfCommit[i]);
    // The repeated node of develop is hollow, unless it is all that is left of the commit.
    const hollow = commit.ghostOf !== -1 && !scene.visibility?.promoted.has(i);
    ctx.beginPath();
    if (commit.kind === 'merge' || hollow) {
      // A merge, and the repeated node of develop, are hollow.
      ctx.arc(x, y, MERGE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = scene.ui.background;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      const isTip = data.refsByCommit.get(i)?.some((ref) => ref.kind === 'branch') ?? false;
      ctx.arc(x, y, isTip ? TIP_RADIUS : NODE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
}

function pillPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number): void {
  const r = LABEL_RADIUS;
  const right = x + width;
  const bottom = y + LABEL_HEIGHT;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(right, y, right, bottom, r);
  ctx.arcTo(right, bottom, x, bottom, r);
  ctx.arcTo(x, bottom, x, y, r);
  ctx.arcTo(x, y, right, y, r);
  ctx.closePath();
}

interface Pill {
  text: string;
  color: string;
  filled: boolean;
}

function pillsOf(scene: RenderScene, data: MapData, refs: readonly Ref[]): Pill[] {
  const pills: Pill[] = [];
  for (const ref of refs) {
    // The label of a hidden branch is not drawn, wherever its commit is.
    if (ref.kind === 'branch' && scene.visibility?.hiddenRefs.has(ref.name)) continue;
    if (ref.kind === 'branch') {
      const color = lineColor(scene, data.lineByBranch.get(ref.name));
      pills.push(
        ref.isHead
          ? { text: `HEAD · ${ref.name}`, color, filled: true }
          : { text: ref.name, color, filled: false },
      );
    } else if (ref.kind === 'tag') {
      pills.push({ text: ref.name, color: scene.palette.tag, filled: false });
    } else {
      pills.push({ text: 'HEAD', color: scene.palette.lines.pink, filled: true });
    }
  }
  return pills;
}

function drawLabels(
  ctx: CanvasRenderingContext2D,
  scene: RenderScene,
  data: MapData,
  range: [number, number],
  lanes: [number, number],
): void {
  const lastLane = data.lanes.length - 1;
  ctx.textAlign = 'center';
  for (let i = range[0]; i < range[1]; i++) {
    const commit = data.commits[i];
    if (!commit || commit.lane < lanes[0] || commit.lane > lanes[1]) continue;
    if (scene.visibility && !scene.visibility.commits[i]) continue;
    const x = worldX(commit.x);
    const y = worldY(commit.lane);
    // Labels go above the node, except in the lowest lane, where they go below.
    const below = commit.lane === lastLane && lastLane > 0;
    const direction = below ? 1 : -1;

    if (commit.ghostOf === -1 || scene.visibility?.promoted.has(i)) {
      ctx.font = `bold ${LABEL_FONT_PX}px ${scene.ui.monoFont}`;
      ctx.fillStyle = scene.ui.muted;
      ctx.textBaseline = below ? 'top' : 'bottom';
      ctx.fillText(commit.short, x, y + direction * (MERGE_RADIUS + 5));
    }

    const pills = pillsOf(scene, data, data.refsByCommit.get(i) ?? []);
    const note = commitNote(data, i, scene.t);
    if (note) {
      const color =
        commit.kind === 'merge' ? scene.palette.merge : lineColor(scene, data.lineOfCommit[i]);
      pills.push({ text: note, color, filled: false });
    }
    if (pills.length === 0) continue;
    ctx.font = `${LABEL_FONT_PX}px ${scene.ui.monoFont}`;
    ctx.textBaseline = 'middle';
    pills.forEach((pill, level) => {
      // The pill takes the full width of the name: nothing is cut.
      const width = pillWidth((text) => ctx.measureText(text).width, pill.text);
      const offset = MERGE_RADIUS + 22 + level * PILL_STEP;
      const top = below ? y + offset : y - offset - LABEL_HEIGHT;
      pillPath(ctx, x - width / 2, top, width);
      ctx.lineWidth = 1.5;
      if (pill.filled) {
        ctx.fillStyle = pill.color;
        ctx.fill();
        ctx.fillStyle = scene.ui.background;
      } else {
        ctx.fillStyle = scene.ui.background;
        ctx.fill();
        ctx.strokeStyle = pill.color;
        ctx.stroke();
        ctx.fillStyle = scene.ui.foreground;
      }
      ctx.fillText(pill.text, x, top + LABEL_HEIGHT / 2 + 0.5);
    });
  }
}

function drawLaneNames(
  ctx: CanvasRenderingContext2D,
  scene: RenderScene,
  data: MapData,
  lanes: [number, number],
  bounds: { minX: number; maxX: number },
): void {
  ctx.font = `bold ${LANE_NAME_PX}px ${scene.ui.monoFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let lane = lanes[0]; lane <= lanes[1]; lane++) {
    const info = data.lanes[lane];
    if (!info?.own || !info.label) continue;
    const x = worldX(data.laneEnd[lane] ?? 0) + X_STEP * 0.8;
    if (x < bounds.minX - LABEL_MARGIN || x > bounds.maxX + LABEL_MARGIN) continue;
    ctx.fillStyle = lineColor(
      scene,
      data.lines.find((line) => line.lane === lane),
    );
    ctx.globalAlpha = scene.visibility?.hiddenLanes.has(lane) ? FADED : 1;
    ctx.fillText(info.label, x, worldY(lane));
    ctx.globalAlpha = 1;
  }
}

/** The ring takes the colour of the branch of the selected commit (grey when it is not known). */
export function ringColor(data: MapData, selected: number, palette: Palette): string {
  return palette.lines[data.lineOfCommit[selected]?.colorKey ?? 'grey'];
}

/**
 * A faint bar over each commit and, at the top edge of what is in view, its date and, below, its
 * time (RF-49). The bars are thinned out with the zoom so that the texts never overlap.
 */
function drawTimeBars(
  ctx: CanvasRenderingContext2D,
  scene: RenderScene,
  data: MapData,
  range: [number, number],
  bounds: { minY: number; maxY: number },
): void {
  const ranks = barRanks(data.commits, range, barStride(scene.view.zoom), (i) =>
    scene.visibility ? scene.visibility.commits[i] === true : true,
  );
  if (ranks.length === 0) return;
  ctx.save();
  ctx.font = `${BAR_FONT_PX}px ${scene.ui.monoFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const top = bounds.minY + 3;
  const lineHeight = BAR_FONT_PX + 3;
  for (const i of ranks) {
    const commit = data.commits[i];
    if (!commit) continue;
    const x = worldX(commit.x);
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = scene.ui.muted;
    ctx.lineWidth = 1 / scene.view.zoom;
    ctx.beginPath();
    ctx.moveTo(x, bounds.minY);
    ctx.lineTo(x, bounds.maxY);
    ctx.stroke();

    const { date, time } = formatBar(commit.time);
    const width = ctx.measureText(date).width + 8;
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = scene.ui.background;
    ctx.fillRect(x - width / 2, top - 2, width, 2 * lineHeight + 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = scene.ui.muted;
    ctx.fillText(date, x, top);
    ctx.fillText(time, x, top + lineHeight);
  }
  ctx.restore();
}

function drawRing(ctx: CanvasRenderingContext2D, scene: RenderScene, data: MapData): void {
  const commit = data.commits[scene.selected];
  if (!commit) return;
  ctx.save();
  ctx.translate(worldX(commit.x), worldY(commit.lane));
  ctx.rotate((scene.ringTime / 4000) * Math.PI * 2);
  // The ring has the colour of the branch of the commit, so it reads as part of the map.
  ctx.strokeStyle = ringColor(data, scene.selected, scene.palette);
  ctx.lineWidth = RING_WIDTH;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(0, 0, RING_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Draws one frame. Everything outside of the visible area is skipped. */
export function drawScene(ctx: CanvasRenderingContext2D, scene: RenderScene): void {
  const { data, view, area } = scene;
  ctx.setTransform(scene.pixelRatio, 0, 0, scene.pixelRatio, 0, 0);
  ctx.fillStyle = scene.ui.background;
  ctx.fillRect(0, 0, area.width, area.height);
  if (!data || data.commits.length === 0) return;

  ctx.save();
  ctx.translate(view.panX, view.panY);
  ctx.scale(view.zoom, view.zoom);

  const bounds = viewportBounds(view, area);
  const range = visibleRange(data.ranks, bounds, LABEL_MARGIN);
  const lanes = laneRange(bounds, LANE_GAP, data.lanes.length);

  drawGuides(ctx, scene, data, bounds, lanes);
  if (textVisible(BAR_FONT_PX, view.zoom)) drawTimeBars(ctx, scene, data, range, bounds);
  drawEdges(ctx, scene, data);
  drawNodes(ctx, scene, data, range, lanes);
  // Below the detail threshold the texts are skipped; nodes and edges are always drawn.
  if (textVisible(FONT_PX, view.zoom)) {
    drawLabels(ctx, scene, data, range, lanes);
    drawLaneNames(ctx, scene, data, lanes, bounds);
  }
  if (scene.selected >= 0) drawRing(ctx, scene, data);
  ctx.restore();
}

/** The canvas of the map: keeps its pixel size in step with the area and the display. */
export class MapCanvas {
  private readonly context: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is not available');
    this.context = context;
  }

  resize(area: Size, pixelRatio: number): void {
    const width = Math.max(1, Math.round(area.width * pixelRatio));
    const height = Math.max(1, Math.round(area.height * pixelRatio));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  draw(scene: RenderScene): void {
    drawScene(this.context, scene);
  }
}
