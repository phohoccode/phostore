/**
 * Barrel re-exports for MagicDot presets, CSS color parsing, and 2D canvas renderer.
 */
export { formatRgba, parseDotColor, type RgbaColor } from './magic-dot-color';

export {
  DEFAULT_EDGE_FADE_MASK,
  DEFAULT_MAGIC_DOT_COLOR,
  MAGIC_DOT_PRESETS,
  resolveDotPreset,
  type MagicDotPresetConfig,
  type MagicDotPresetName,
  type PresetOverrides,
  type ResolvedDotPreset,
} from './magic-dot-preset';

export {
  ACTIVE_FACTOR_THRESHOLD,
  POINTER_LERP_FACTOR,
  SNAP_STRENGTH_THRESHOLD,
  STOP_DISTANCE_THRESHOLD,
  STOP_STRENGTH_THRESHOLD,
  STRENGTH_LERP_FACTOR,
  computeDotGrid,
  createPointerState,
  leavePointer,
  movePointer,
  needsAnimationFrame,
  renderDotGrid,
  smoothstep,
  stepPointerState,
  type CanvasDrawContext,
  type DotGridMetrics,
  type DotRenderOptions,
  type PointerState,
} from './magic-dot-renderer';
