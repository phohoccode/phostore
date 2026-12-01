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
