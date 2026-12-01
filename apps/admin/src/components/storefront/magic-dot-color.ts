export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  alphaScale: number;
}

const DEFAULT_PARSED_COLOR: RgbaColor = { r: 53, g: 151, b: 125, alphaScale: 1 };

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseRgbChannel(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clampNumber(Math.round((pct / 100) * 255), 0, 255) : null;
  }
  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) ? clampNumber(Math.round(num), 0, 255) : null;
}

function parseAlpha(raw: string | undefined): number {
  if (!raw) return 1;
  const trimmed = raw.trim();
  if (!trimmed) return 1;
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clampNumber(pct / 100, 0, 1) : 1;
  }
  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) ? clampNumber(num, 0, 1) : 1;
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
  const s = clampNumber(sPct, 0, 100) / 100;
  const l = clampNumber(lPct, 0, 100) / 100;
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
  const effectiveAlpha = clampNumber(opacity * color.alphaScale, 0, 1);
  const roundedAlpha = Math.round(effectiveAlpha * 10000) / 10000;
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${roundedAlpha})`;
}
