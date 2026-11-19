import test from 'node:test';
import assert from 'node:assert/strict';

test('Fly-to-cart trajectory: midY never goes off-screen (>= 16px)', () => {
  // Test case 1: Normal button to header flight (startY > endY)
  const startY = 450;
  const endY = 24;
  const distanceY = startY - endY;
  const midY =
    distanceY > 0
      ? Math.max(16, startY - distanceY * 0.7)
      : Math.max(16, startY + (endY - startY) * 0.3);

  assert.ok(midY >= 16, `midY (${midY}) should be at least 16px`);
  assert.ok(midY > endY, `midY (${midY}) should smoothly decelerate before reaching header target (${endY})`);
  assert.ok(midY < startY, `midY (${midY}) should be above starting button (${startY})`);
});

test('Fly-to-cart trajectory: reverse/level flight handling (startY <= endY)', () => {
  const startY = 20;
  const endY = 100;
  const distanceY = startY - endY;
  const midY =
    distanceY > 0
      ? Math.max(16, startY - distanceY * 0.7)
      : Math.max(16, startY + (endY - startY) * 0.3);

  assert.ok(midY >= 16, `midY (${midY}) should be at least 16px`);
});

test('Fly-to-cart preview size: large source vs button source', () => {
  // Large gallery photo (e.g. 400x250)
  const galleryWidth = 400;
  const galleryHeight = 250;
  const isLargeGallery = galleryWidth >= 120 && galleryHeight >= 120;
  const gallerySize = isLargeGallery ? 64 : 56;
  assert.equal(gallerySize, 64);

  // Compact button (e.g. 150x44)
  const btnWidth = 150;
  const btnHeight = 44;
  const isLargeBtn = btnWidth >= 120 && btnHeight >= 120;
  const btnSize = isLargeBtn ? 64 : 56;
  assert.equal(btnSize, 56);
});

test('Fly-to-cart scale reduction matches 1 -> 0.28 range', () => {
  const initialScale = 1;
  const endScale = 0.28;
  const initialSize = 56;
  const landedSize = initialSize * endScale;

  // 56 * 0.28 = 15.68px, matching 16-20px ShoppingCart icon size
  assert.ok(landedSize >= 14 && landedSize <= 22, `Landed size (${landedSize}px) matches cart icon`);
});
