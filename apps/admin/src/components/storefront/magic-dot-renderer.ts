import { clampNumber, formatRgba, type RgbaColor } from './magic-dot-color';

export const POINTER_LERP_FACTOR = 0.14;
export const STRENGTH_LERP_FACTOR = 0.12;
export const SNAP_STRENGTH_THRESHOLD = 0.01;
export const ACTIVE_FACTOR_THRESHOLD = 0.005;
export const STOP_STRENGTH_THRESHOLD = 0.004;
export const STOP_DISTANCE_THRESHOLD = 0.25;

export interface DotGridMetrics {
  cols: number;
  rows: number;
  startX: number;
  startY: number;
  spacing: number;
}

export interface PointerState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  strength: number;
  targetStrength: number;
  hasPointer: boolean;
}

export interface DotRenderOptions {
  width: number;
  height: number;
  spacing: number;
  dotSize: number;
  activeDotSize: number;
  baseOpacity: number;
  activeOpacity: number;
  interactionRadius: number;
  color: RgbaColor;
  pointer: PointerState;
  interactive: boolean;
}

/** Minimal 2D canvas drawing contract for browser rendering and deterministic tests. */
export interface CanvasDrawContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  clearRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  fill(): void;
}

export function smoothstep(t: number): number {
  const x = clampNumber(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Computes evenly spaced dot coordinates centered symmetrically inside the container.
 * Uses a 1px inset margin from boundaries so edge dots do not get sliced in half when dimensions are multiples of spacing.
 */
export function computeDotGrid(width: number, height: number, spacing: number): DotGridMetrics {
  if (width <= 0 || height <= 0 || spacing <= 0) {
    return { cols: 0, rows: 0, startX: 0, startY: 0, spacing };
  }

  const colGaps = width >= 2 ? Math.floor((width - 2) / spacing) : 0;
  const rowGaps = height >= 2 ? Math.floor((height - 2) / spacing) : 0;
  const cols = Math.max(1, colGaps + 1);
  const rows = Math.max(1, rowGaps + 1);

  const totalGridWidth = (cols - 1) * spacing;
  const totalGridHeight = (rows - 1) * spacing;

  return {
    cols,
    rows,
    startX: (width - totalGridWidth) / 2,
    startY: (height - totalGridHeight) / 2,
    spacing,
  };
}

export function createPointerState(): PointerState {
  return {
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    strength: 0,
    targetStrength: 0,
    hasPointer: false,
  };
}

/**
 * Updates target coordinates on pointer enter/move.
 * If previous strength has faded below SNAP_STRENGTH_THRESHOLD (0.01), snaps immediately
 * to the new cursor position so no luminous streak flies from an old exit point.
 */
export function movePointer(state: PointerState, x: number, y: number): void {
  if (!state.hasPointer || state.strength <= SNAP_STRENGTH_THRESHOLD) {
    state.x = x;
    state.y = y;
  }
  state.targetX = x;
  state.targetY = y;
  state.targetStrength = 1;
  state.hasPointer = true;
}

export function leavePointer(state: PointerState): void {
  state.targetStrength = 0;
  state.hasPointer = false;
}

/**
 * Advances pointer lerp (0.14) and strength fade lerp (0.12).
 * Returns whether further animation frames are required; locks strength = 0 upon fade-out completion
 * and settles stationary cursor for zero-CPU idle.
 */
export function stepPointerState(state: PointerState, dtScale = 1): { animating: boolean } {
  const scale = clampNumber(dtScale, 0.1, 2.5);
  const pointerAlpha =
    scale === 1 ? POINTER_LERP_FACTOR : 1 - Math.pow(1 - POINTER_LERP_FACTOR, scale);
  const strengthAlpha =
    scale === 1 ? STRENGTH_LERP_FACTOR : 1 - Math.pow(1 - STRENGTH_LERP_FACTOR, scale);

  state.x += (state.targetX - state.x) * pointerAlpha;
  state.y += (state.targetY - state.y) * pointerAlpha;
  state.strength += (state.targetStrength - state.strength) * strengthAlpha;

  if (state.targetStrength === 0 && state.strength <= STOP_STRENGTH_THRESHOLD) {
    state.strength = 0;
    return { animating: false };
  }

  if (state.targetStrength === 1) {
    const dist = Math.hypot(state.targetX - state.x, state.targetY - state.y);
    if (dist <= STOP_DISTANCE_THRESHOLD && Math.abs(1 - state.strength) <= STOP_STRENGTH_THRESHOLD) {
      state.x = state.targetX;
      state.y = state.targetY;
      state.strength = 1;
      return { animating: false };
    }
  }

  return { animating: true };
}

export function needsAnimationFrame(state: PointerState): boolean {
  if (state.targetStrength > 0) {
    const dist = Math.hypot(state.targetX - state.x, state.targetY - state.y);
    return dist > STOP_DISTANCE_THRESHOLD || Math.abs(1 - state.strength) > STOP_STRENGTH_THRESHOLD;
  }
  return state.strength > 0;
}

function dotSmoothFactor(
  x: number,
  y: number,
  pointer: PointerState,
  interactionRadius: number,
): number {
  if (interactionRadius <= 0 || pointer.strength <= ACTIVE_FACTOR_THRESHOLD) return 0;
  const dist = Math.hypot(x - pointer.x, y - pointer.y);
  if (dist >= interactionRadius) return 0;
  const f = 1 - dist / interactionRadius;
  return smoothstep(f) * pointer.strength;
}

/**
 * Two-pass non-overlapping canvas renderer:
 * - Pass 1 batches all static dots (smoothFactor <= 0.005) into one beginPath() + fill().
 * - Pass 2 scans only the bounding box around the cursor and draws each active dot once.
 */
export function renderDotGrid(ctx: CanvasDrawContext, options: DotRenderOptions): void {
  const {
    width,
    height,
    spacing,
    dotSize,
    activeDotSize,
    baseOpacity,
    activeOpacity,
    interactionRadius,
    color,
    pointer,
    interactive,
  } = options;

  ctx.clearRect(0, 0, width, height);

  const grid = computeDotGrid(width, height, spacing);
  if (grid.cols === 0 || grid.rows === 0) return;

  const isInteractiveActive =
    interactive && interactionRadius > 0 && pointer.strength > ACTIVE_FACTOR_THRESHOLD;

  let minCol = 0;
  let maxCol = -1;
  let minRow = 0;
  let maxRow = -1;

  if (isInteractiveActive) {
    minCol = Math.max(0, Math.floor((pointer.x - interactionRadius - grid.startX) / grid.spacing));
    maxCol = Math.min(
      grid.cols - 1,
      Math.ceil((pointer.x + interactionRadius - grid.startX) / grid.spacing),
    );
    minRow = Math.max(0, Math.floor((pointer.y - interactionRadius - grid.startY) / grid.spacing));
    maxRow = Math.min(
      grid.rows - 1,
      Math.ceil((pointer.y + interactionRadius - grid.startY) / grid.spacing),
    );
  }

  // Pass 1: static dots in a single beginPath() + fill(), excluding active dots
  let hasStaticDot = false;
  ctx.beginPath();
  for (let row = 0; row < grid.rows; row += 1) {
    const y = grid.startY + row * grid.spacing;
    const rowInBox = isInteractiveActive && row >= minRow && row <= maxRow;

    for (let col = 0; col < grid.cols; col += 1) {
      const x = grid.startX + col * grid.spacing;
      if (rowInBox && col >= minCol && col <= maxCol) {
        if (dotSmoothFactor(x, y, pointer, interactionRadius) > ACTIVE_FACTOR_THRESHOLD) {
          continue;
        }
      }
      ctx.moveTo(x + dotSize, y);
      ctx.arc(x, y, dotSize, 0, Math.PI * 2);
      hasStaticDot = true;
    }
  }
  if (hasStaticDot) {
    ctx.fillStyle = formatRgba(color, baseOpacity);
    ctx.fill();
  }

  if (!isInteractiveActive || maxCol < minCol || maxRow < minRow) return;

  // Pass 2: bounding-box only for active dots (> 0.005 smoothFactor)
  for (let row = minRow; row <= maxRow; row += 1) {
    const y = grid.startY + row * grid.spacing;
    for (let col = minCol; col <= maxCol; col += 1) {
      const x = grid.startX + col * grid.spacing;
      const factor = dotSmoothFactor(x, y, pointer, interactionRadius);
      if (factor <= ACTIVE_FACTOR_THRESHOLD) continue;

      const radius = dotSize + (activeDotSize - dotSize) * factor;
      const opacity = baseOpacity + (activeOpacity - baseOpacity) * factor;

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = formatRgba(color, opacity);
      ctx.fill();
    }
  }
}
