export type MagicDotPresetName = 'hero' | 'section' | 'compact';

export interface MagicDotPresetConfig {
  spacing: number;
  dotSize: number;
  activeDotSize: number;
  baseOpacity: number;
  darkBaseOpacity: number;
  activeOpacity: number;
  interactionRadius: number;
  edgeFadeMask: string;
}

export const DEFAULT_MAGIC_DOT_COLOR = '#35977D';
export const DEFAULT_EDGE_FADE_MASK =
  'radial-gradient(ellipse at center, rgba(0,0,0,1) 40%, rgba(0,0,0,0) 85%)';

export const POINTER_LERP_FACTOR = 0.14;
export const STRENGTH_LERP_FACTOR = 0.12;
export const SNAP_STRENGTH_THRESHOLD = 0.01;
export const ACTIVE_FACTOR_THRESHOLD = 0.005;
export const STOP_STRENGTH_THRESHOLD = 0.004;
export const STOP_DISTANCE_THRESHOLD = 0.25;

/**
 * Shared presets keeping uniform 22px dot density across sections on the same page
 * while tuning opacity and active radius for hero, standard section, and compact bands.
 */
export const MAGIC_DOT_PRESETS: Record<MagicDotPresetName, MagicDotPresetConfig> = {
  hero: {
    spacing: 22,
    dotSize: 1.1,
    activeDotSize: 1.75,
    baseOpacity: 0.11,
    darkBaseOpacity: 0.095,
    activeOpacity: 0.42,
    interactionRadius: 130,
    edgeFadeMask: DEFAULT_EDGE_FADE_MASK,
  },
  section: {
    spacing: 22,
    dotSize: 1.0,
    activeDotSize: 1.65,
    baseOpacity: 0.09,
    darkBaseOpacity: 0.08,
    activeOpacity: 0.36,
    interactionRadius: 130,
    edgeFadeMask: DEFAULT_EDGE_FADE_MASK,
  },
  compact: {
    spacing: 22,
    dotSize: 1.0,
    activeDotSize: 1.6,
    baseOpacity: 0.08,
    darkBaseOpacity: 0.07,
    activeOpacity: 0.32,
    interactionRadius: 130,
    edgeFadeMask: DEFAULT_EDGE_FADE_MASK,
  },
};

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  alphaScale: number;
}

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

export interface ResolvedDotPreset {
  spacing: number;
  dotSize: number;
  activeDotSize: number;
  baseOpacity: number;
  activeOpacity: number;
  interactionRadius: number;
  edgeFadeMask: string;
}

export interface PresetOverrides {
  spacing?: number;
  dotSize?: number;
  activeDotSize?: number;
  baseOpacity?: number;
  activeOpacity?: number;
  interactionRadius?: number;
  isDark?: boolean;
  edgeFade?: boolean | string;
}

export function resolveDotPreset(
  preset: MagicDotPresetName = 'section',
  overrides: PresetOverrides = {},
): ResolvedDotPreset {
  const base = MAGIC_DOT_PRESETS[preset] ?? MAGIC_DOT_PRESETS.section;
  const defaultOpacity = overrides.isDark ? base.darkBaseOpacity : base.baseOpacity;

  return {
    spacing: overrides.spacing ?? base.spacing,
    dotSize: overrides.dotSize ?? base.dotSize,
    activeDotSize: overrides.activeDotSize ?? base.activeDotSize,
    baseOpacity: overrides.baseOpacity ?? defaultOpacity,
    activeOpacity: overrides.activeOpacity ?? base.activeOpacity,
    interactionRadius: overrides.interactionRadius ?? base.interactionRadius,
    edgeFadeMask:
      overrides.edgeFade === false
        ? 'none'
        : typeof overrides.edgeFade === 'string'
          ? overrides.edgeFade
          : base.edgeFadeMask,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function parseRgbChannel(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp(Math.round((pct / 100) * 255), 0, 255) : null;
  }
  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) ? clamp(Math.round(num), 0, 255) : null;
}

function parseAlpha(raw: string | undefined): number {
  if (!raw) return 1;
  const trimmed = raw.trim();
  if (!trimmed) return 1;
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp(pct / 100, 0, 1) : 1;
  }
  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) ? clamp(num, 0, 1) : 1;
}

function parseHue(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  let deg: number;
  if (trimmed.endsWith('deg')) {
    deg = Number.parseFloat(trimmed.slice(0, -3));
  } else if (trimmed.endsWith('rad')) {
    deg = (Number.parseFloat(trimmed.slice(0, -3)) * 180) / Math.PI;
  } else if (trimmed.endsWith('turn')) {
    deg = Number.parseFloat(trimmed.slice(0, -4)) * 360;
  } else {
    deg = Number.parseFloat(trimmed);
  }
  if (!Number.isFinite(deg)) return null;
  return ((deg % 360) + 360) % 360;
}

function hslToRgb(h: number, sPct: number, lPct: number): { r: number; g: number; b: number } {
  const s = clamp(sPct, 0, 100) / 100;
  const l = clamp(lPct, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (h < 60) {
    rPrime = c;
    gPrime = x;
  } else if (h < 120) {
    rPrime = x;
    gPrime = c;
  } else if (h < 180) {
    gPrime = c;
    bPrime = x;
  } else if (h < 240) {
    gPrime = x;
    bPrime = c;
  } else if (h < 300) {
    rPrime = x;
    bPrime = c;
  } else {
    rPrime = c;
    bPrime = x;
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}

function splitCssVarArgs(inner: string): { varName: string; fallback?: string } {
  let depth = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      return {
        varName: inner.slice(0, i).trim(),
        fallback: inner.slice(i + 1).trim(),
      };
    }
  }
  return { varName: inner.trim() };
}

function parseHexColor(hex: string): RgbaColor | null {
  const raw = hex.slice(1).trim();
  if (!/^[0-9a-fA-F]+$/.test(raw)) return null;

  if (raw.length === 3 || raw.length === 4) {
    const r = Number.parseInt(raw[0]! + raw[0]!, 16);
    const g = Number.parseInt(raw[1]! + raw[1]!, 16);
    const b = Number.parseInt(raw[2]! + raw[2]!, 16);
    const alphaScale = raw.length === 4 ? Number.parseInt(raw[3]! + raw[3]!, 16) / 255 : 1;
    return { r, g, b, alphaScale };
  }

  if (raw.length === 6 || raw.length === 8) {
    const r = Number.parseInt(raw.slice(0, 2), 16);
    const g = Number.parseInt(raw.slice(2, 4), 16);
    const b = Number.parseInt(raw.slice(4, 6), 16);
    const alphaScale = raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, alphaScale };
  }

  return null;
}

function parseFunctionalColor(input: string): RgbaColor | null {
  const match = /^(rgba?|hsla?)\((.+)\)$/i.exec(input);
  if (!match) return null;

  const fn = match[1]!.toLowerCase();
  const body = match[2]!.trim();

  // Support both comma-separated and CSS Color 4 space/slash syntax.
  const slashParts = body.split('/');
  const colorPart = slashParts[0]!.trim();
  const slashAlpha = slashParts.length > 1 ? slashParts[1] : undefined;

  const tokens = colorPart.includes(',')
    ? colorPart.split(',').map((t) => t.trim())
    : colorPart.split(/\s+/).filter(Boolean);

  if (tokens.length < 3) return null;
  const alphaToken = slashAlpha ?? tokens[3];

  if (fn === 'rgb' || fn === 'rgba') {
    const r = parseRgbChannel(tokens[0]!);
    const g = parseRgbChannel(tokens[1]!);
    const b = parseRgbChannel(tokens[2]!);
    if (r === null || g === null || b === null) return null;
    return { r, g, b, alphaScale: parseAlpha(alphaToken) };
  }

  const h = parseHue(tokens[0]!);
  const s = Number.parseFloat(tokens[1]!.replace('%', ''));
  const l = Number.parseFloat(tokens[2]!.replace('%', ''));
  if (h === null || !Number.isFinite(s) || !Number.isFinite(l)) return null;

  const { r, g, b } = hslToRgb(h, s, l);
  return { r, g, b, alphaScale: parseAlpha(alphaToken) };
}

const DEFAULT_PARSED_COLOR: RgbaColor = { r: 53, g: 151, b: 125, alphaScale: 1 };

/**
 * Parses #hex, rgb()/rgba(), hsl()/hsla(), and var(--token[, fallback]) strings into RGB + alphaScale.
 */
export function parseDotColor(
  input: string | undefined,
  resolveCssVar?: (name: string) => string | null | undefined,
  depth = 0,
): RgbaColor {
  if (!input || depth > 8) return DEFAULT_PARSED_COLOR;
  const trimmed = input.trim();
  if (!trimmed) return DEFAULT_PARSED_COLOR;

  if (trimmed.startsWith('var(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(4, -1);
    const { varName, fallback } = splitCssVarArgs(inner);
    if (varName.startsWith('--') && resolveCssVar) {
      const resolved = resolveCssVar(varName)?.trim();
      if (resolved) {
        return parseDotColor(resolved, resolveCssVar, depth + 1);
      }
    }
    if (fallback) {
      return parseDotColor(fallback, resolveCssVar, depth + 1);
    }
    return DEFAULT_PARSED_COLOR;
  }

  if (trimmed.startsWith('#')) {
    return parseHexColor(trimmed) ?? DEFAULT_PARSED_COLOR;
  }

  if (
    trimmed.toLowerCase().startsWith('rgb(') ||
    trimmed.toLowerCase().startsWith('rgba(') ||
    trimmed.toLowerCase().startsWith('hsl(') ||
    trimmed.toLowerCase().startsWith('hsla(')
  ) {
    return parseFunctionalColor(trimmed) ?? DEFAULT_PARSED_COLOR;
  }

  return DEFAULT_PARSED_COLOR;
}

export function formatRgba(color: RgbaColor, opacity: number): string {
  const effectiveAlpha = clamp(opacity * color.alphaScale, 0, 1);
  const roundedAlpha = Math.round(effectiveAlpha * 10000) / 10000;
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${roundedAlpha})`;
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
  const scale = clamp(dtScale, 0.1, 2.5);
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
