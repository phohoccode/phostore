import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDotGrid,
  createPointerState,
  formatRgba,
  leavePointer,
  MAGIC_DOT_PRESETS,
  movePointer,
  parseDotColor,
  renderDotGrid,
  resolveDotPreset,
  stepPointerState,
  type CanvasDrawContext,
} from './magic-dot-core';

interface RecordedFill {
  fillStyle: string;
  circles: Array<{ x: number; y: number; r: number }>;
}

function createMockCanvasContext() {
  const fills: RecordedFill[] = [];
  let currentCircles: Array<{ x: number; y: number; r: number }> = [];
  let clearedCount = 0;

  const ctx: CanvasDrawContext = {
    fillStyle: '',
    clearRect() {
      clearedCount += 1;
    },
    beginPath() {
      currentCircles = [];
    },
    moveTo() {
      // Tracked implicitly by arc calls
    },
    arc(x, y, radius) {
      currentCircles.push({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, r: radius });
    },
    fill() {
      fills.push({
        fillStyle: String(this.fillStyle),
        circles: [...currentCircles],
      });
    },
  };

  return {
    ctx,
    fills,
    getClearedCount: () => clearedCount,
  };
}

test('parseDotColor supports #hex, rgb(), hsl(), and var(--token) formats', () => {
  assert.deepEqual(parseDotColor('#35977D'), { r: 53, g: 151, b: 125, alphaScale: 1 });
  assert.deepEqual(parseDotColor('#397'), { r: 51, g: 153, b: 119, alphaScale: 1 });
  assert.deepEqual(parseDotColor('rgb(53, 151, 125)'), { r: 53, g: 151, b: 125, alphaScale: 1 });
  assert.deepEqual(parseDotColor('rgba(53 151 125 / 50%)'), {
    r: 53,
    g: 151,
    b: 125,
    alphaScale: 0.5,
  });

  const hsl = parseDotColor('hsl(164, 48%, 40%)');
  assert.ok(Math.abs(hsl.r - 53) <= 1 && Math.abs(hsl.g - 151) <= 1 && Math.abs(hsl.b - 125) <= 1);

  const fromVar = parseDotColor('var(--primary, #000000)', (name) =>
    name === '--primary' ? '#35977D' : undefined,
  );
  assert.deepEqual(fromVar, { r: 53, g: 151, b: 125, alphaScale: 1 });

  const fallbackVar = parseDotColor('var(--missing-token, rgb(15, 23, 42))', () => '');
  assert.deepEqual(fallbackVar, { r: 15, g: 23, b: 42, alphaScale: 1 });
});

test('presets preserve 22px spacing across sections and tune light/dark baseOpacity', () => {
  const hero = resolveDotPreset('hero', { isDark: false });
  const section = resolveDotPreset('section', { isDark: false });
  const compact = resolveDotPreset('compact', { isDark: false });
  const darkHero = resolveDotPreset('hero', { isDark: true });

  assert.equal(hero.spacing, 22);
  assert.equal(section.spacing, 22);
  assert.equal(compact.spacing, 22);
  assert.ok(hero.baseOpacity >= 0.08 && hero.baseOpacity <= 0.14);
  assert.ok(darkHero.baseOpacity < hero.baseOpacity && darkHero.baseOpacity >= 0.07);
  assert.ok(compact.baseOpacity >= 0.06 && compact.baseOpacity <= 0.12);
  assert.ok(hero.activeOpacity >= 0.35 && hero.activeOpacity <= 0.45);
  assert.equal(MAGIC_DOT_PRESETS.hero.activeOpacity, 0.42);
});

test('computeDotGrid centers grid symmetrically within container bounds', () => {
  const grid = computeDotGrid(200, 110, 22);
  const firstX = grid.startX;
  const lastX = grid.startX + (grid.cols - 1) * grid.spacing;
  const firstY = grid.startY;
  const lastY = grid.startY + (grid.rows - 1) * grid.spacing;

  assert.ok(Math.abs(firstX - (200 - lastX)) < 1e-6);
  assert.ok(Math.abs(firstY - (110 - lastY)) < 1e-6);
  assert.ok(firstX >= 1 && firstY >= 1);
});

test('renderDotGrid draws Pass 1 and Pass 2 without overlapping coordinates and hits exact activeOpacity at center', () => {
  const width = 220;
  const height = 220;
  const spacing = 22;
  const grid = computeDotGrid(width, height, spacing);
  const centerX = grid.startX + Math.floor(grid.cols / 2) * spacing;
  const centerY = grid.startY + Math.floor(grid.rows / 2) * spacing;

  const pointer = createPointerState();
  movePointer(pointer, centerX, centerY);
  pointer.strength = 1;

  const { ctx, fills, getClearedCount } = createMockCanvasContext();
  const color = parseDotColor('#35977D');

  renderDotGrid(ctx, {
    width,
    height,
    spacing,
    dotSize: 1.2,
    activeDotSize: 2.0,
    baseOpacity: 0.2,
    activeOpacity: 0.74,
    interactionRadius: 130,
    color,
    pointer,
    interactive: true,
  });

  assert.equal(getClearedCount(), 1);
  assert.ok(fills.length >= 2, 'Expected Pass 1 batch fill plus Pass 2 active fills');

  // Pass 1 must use baseOpacity in a single fill() call
  const pass1 = fills[0]!;
  assert.equal(pass1.fillStyle, formatRgba(color, 0.2));

  // Verify every dot coordinate across Pass 1 + Pass 2 is drawn exactly once
  const seen = new Set<string>();
  for (const batch of fills) {
    for (const circle of batch.circles) {
      const key = `${circle.x},${circle.y}`;
      assert.equal(seen.has(key), false, `Duplicate draw detected at ${key}`);
      seen.add(key);
    }
  }
  assert.equal(seen.size, grid.cols * grid.rows);

  // Verify the dot at cursor center reaches exact activeOpacity and activeDotSize
  const roundedCenterX = Math.round(centerX * 1000) / 1000;
  const roundedCenterY = Math.round(centerY * 1000) / 1000;
  const centerFill = fills
    .slice(1)
    .find((f) =>
      f.circles.some((c) => c.x === roundedCenterX && c.y === roundedCenterY),
    );
  assert.ok(centerFill, 'Expected an active Pass 2 draw at exact cursor center');
  assert.equal(centerFill.fillStyle, formatRgba(color, 0.74));
  assert.equal(centerFill.circles[0]!.r, 2.0);
});

test('renderDotGrid stays purely static when interactive is false', () => {
  const width = 160;
  const height = 160;
  const spacing = 22;
  const grid = computeDotGrid(width, height, spacing);

  const pointer = createPointerState();
  movePointer(pointer, 80, 80);
  pointer.strength = 1;

  const { ctx, fills } = createMockCanvasContext();
  const color = parseDotColor('#35977D');

  renderDotGrid(ctx, {
    width,
    height,
    spacing,
    dotSize: 1.2,
    activeDotSize: 2.0,
    baseOpacity: 0.2,
    activeOpacity: 0.75,
    interactionRadius: 130,
    color,
    pointer,
    interactive: false,
  });

  assert.equal(fills.length, 1);
  assert.equal(fills[0]!.fillStyle, formatRgba(color, 0.2));
  assert.equal(fills[0]!.circles.length, grid.cols * grid.rows);
  assert.ok(fills[0]!.circles.every((c) => c.r === 1.2));
});

test('pointer snaps on re-entry when strength <= 0.01 and resets strength to 0 on fade-out completion', () => {
  const pointer = createPointerState();

  // First entry at (40, 40)
  movePointer(pointer, 40, 40);
  assert.equal(pointer.x, 40);
  assert.equal(pointer.y, 40);

  // Leave and step until fade-out stops
  leavePointer(pointer);
  let animating = true;
  let guard = 0;
  while (animating && guard < 300) {
    animating = stepPointerState(pointer).animating;
    guard += 1;
  }

  assert.equal(animating, false);
  assert.equal(pointer.strength, 0);

  // Simulate near-zero strength (<= 0.01) before re-entry at a distant point (320, 180)
  pointer.strength = 0.008;
  movePointer(pointer, 320, 180);

  assert.equal(pointer.x, 320);
  assert.equal(pointer.y, 180);
  assert.equal(pointer.targetX, 320);
  assert.equal(pointer.targetY, 180);
});
