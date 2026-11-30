'use client';

import React, { useEffect, useRef } from 'react';
import {
  createPointerState,
  DEFAULT_MAGIC_DOT_COLOR,
  leavePointer,
  movePointer,
  needsAnimationFrame,
  parseDotColor,
  renderDotGrid,
  resolveDotPreset,
  stepPointerState,
  type MagicDotPresetName,
} from './magic-dot-core';

export interface MagicDotBackgroundProps {
  /** Shared layout density preset across sections (`spacing: 22px`). */
  preset?: MagicDotPresetName;
  /** Supports `#hex`, `rgb()`, `hsl()`, and `var(--token)` strings. */
  color?: string;
  spacing?: number;
  dotSize?: number;
  activeDotSize?: number;
  baseOpacity?: number;
  activeOpacity?: number;
  interactionRadius?: number;
  /** Automatically lowers resting dot opacity on dark surfaces unless `baseOpacity` is specified. */
  surface?: 'light' | 'dark' | 'auto';
  /** Enables cursor glow when device supports `(hover: hover) and (pointer: fine)` and no reduced-motion. */
  interactive?: boolean;
  /** Radial mask fade on container edges. Pass `false` to disable or a custom CSS gradient string. */
  edgeFade?: boolean | string;
  /** Uses `position: fixed` instead of section-scoped `position: absolute`. */
  fixed?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function MagicDotBackground({
  preset = 'section',
  color = `var(--primary, ${DEFAULT_MAGIC_DOT_COLOR})`,
  spacing,
  dotSize,
  activeDotSize,
  baseOpacity,
  activeOpacity,
  interactionRadius,
  surface = 'auto',
  interactive = true,
  edgeFade = true,
  fixed = false,
  className,
  style,
}: MagicDotBackgroundProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialPreset = resolveDotPreset(preset, {
    spacing,
    dotSize,
    activeDotSize,
    baseOpacity,
    activeOpacity,
    interactionRadius,
    isDark: surface === 'dark',
    edgeFade,
  });

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pointer = createPointerState();
    let rafId: number | null = null;
    let lastTimestamp = 0;
    let logicalWidth = 0;
    let logicalHeight = 0;
    let isInView = true;
    let isPageVisible = document.visibilityState !== 'hidden';
    let isDarkTheme =
      surface === 'dark' ||
      (surface === 'auto' && document.documentElement.classList.contains('dark'));

    const hoverFineMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: hover) and (pointer: fine)')
        : null;
    const reducedMotionMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const computeIsInteractive = (): boolean => {
      if (!interactive) return false;
      if (hoverFineMql && !hoverFineMql.matches) return false;
      if (reducedMotionMql && reducedMotionMql.matches) return false;
      return true;
    };

    let effectiveInteractive = computeIsInteractive();

    const resolveCssVar = (varName: string): string => {
      const wrapperValue = getComputedStyle(wrapper).getPropertyValue(varName).trim();
      if (wrapperValue) return wrapperValue;
      return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    };

    let parsedColor = parseDotColor(color, resolveCssVar);
    let resolvedConfig = resolveDotPreset(preset, {
      spacing,
      dotSize,
      activeDotSize,
      baseOpacity,
      activeOpacity,
      interactionRadius,
      isDark: isDarkTheme,
      edgeFade,
    });

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = 0;
    };

    const drawCurrentFrame = () => {
      if (logicalWidth <= 0 || logicalHeight <= 0) return;
      renderDotGrid(ctx, {
        width: logicalWidth,
        height: logicalHeight,
        spacing: resolvedConfig.spacing,
        dotSize: resolvedConfig.dotSize,
        activeDotSize: resolvedConfig.activeDotSize,
        baseOpacity: resolvedConfig.baseOpacity,
        activeOpacity: resolvedConfig.activeOpacity,
        interactionRadius: resolvedConfig.interactionRadius,
        color: parsedColor,
        pointer,
        interactive: effectiveInteractive,
      });
    };

    const tick = (timestamp: number) => {
      rafId = null;
      if (!isInView || !isPageVisible || !effectiveInteractive) {
        lastTimestamp = 0;
        return;
      }

      const dtScale = lastTimestamp > 0 ? (timestamp - lastTimestamp) / 16.6667 : 1;
      lastTimestamp = timestamp;

      const { animating } = stepPointerState(pointer, dtScale);
      drawCurrentFrame();

      if (animating) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        lastTimestamp = 0;
      }
    };

    const ensureLoopRunning = () => {
      if (rafId !== null || !isInView || !isPageVisible || !effectiveInteractive) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const syncCanvasSize = () => {
      const rect = wrapper.getBoundingClientRect();
      const nextWidth = Math.max(0, rect.width);
      const nextHeight = Math.max(0, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const pixelWidth = Math.max(1, Math.round(nextWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(nextHeight * dpr));

      logicalWidth = nextWidth;
      logicalHeight = nextHeight;

      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCurrentFrame();
    };

    const refreshThemeTokens = () => {
      isDarkTheme =
        surface === 'dark' ||
        (surface === 'auto' && document.documentElement.classList.contains('dark'));
      parsedColor = parseDotColor(color, resolveCssVar);
      resolvedConfig = resolveDotPreset(preset, {
        spacing,
        dotSize,
        activeDotSize,
        baseOpacity,
        activeOpacity,
        interactionRadius,
        isDark: isDarkTheme,
        edgeFade,
      });
      drawCurrentFrame();
    };

    const handleMediaChange = () => {
      const nextInteractive = computeIsInteractive();
      if (nextInteractive === effectiveInteractive) return;
      effectiveInteractive = nextInteractive;
      if (!effectiveInteractive) {
        pointer.strength = 0;
        pointer.targetStrength = 0;
        pointer.hasPointer = false;
        stopLoop();
      }
      drawCurrentFrame();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!effectiveInteractive || !isInView || !isPageVisible) return;
      if (event.pointerType === 'touch') return;

      const rect = wrapper.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      const isInside =
        localX >= 0 && localX <= rect.width && localY >= 0 && localY <= rect.height;

      if (isInside) {
        movePointer(pointer, localX, localY);
        ensureLoopRunning();
      } else if (pointer.hasPointer || pointer.targetStrength > 0) {
        leavePointer(pointer);
        ensureLoopRunning();
      }
    };

    const handlePointerExit = () => {
      if (!effectiveInteractive) return;
      if (pointer.hasPointer || pointer.targetStrength > 0 || pointer.strength > 0) {
        leavePointer(pointer);
        if (isInView && isPageVisible) {
          ensureLoopRunning();
        }
      }
    };

    const handleVisibilityChange = () => {
      isPageVisible = document.visibilityState !== 'hidden';
      if (!isPageVisible) {
        stopLoop();
        return;
      }
      drawCurrentFrame();
      if (effectiveInteractive && isInView && needsAnimationFrame(pointer)) {
        ensureLoopRunning();
      }
    };

    // Initial measurement & static render
    syncCanvasSize();

    // Observers
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    resizeObserver?.observe(wrapper);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              const visibleNow = entry.isIntersecting && entry.intersectionRatio >= 0.05;
              if (visibleNow === isInView) return;
              isInView = visibleNow;
              if (!isInView) {
                stopLoop();
                return;
              }
              drawCurrentFrame();
              if (effectiveInteractive && isPageVisible && needsAnimationFrame(pointer)) {
                ensureLoopRunning();
              }
            },
            { threshold: 0.05 },
          )
        : null;
    intersectionObserver?.observe(wrapper);

    const themeObserver =
      surface === 'auto' && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => refreshThemeTokens())
        : null;
    themeObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    // Real-time listeners
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointercancel', handlePointerExit);
    window.addEventListener('blur', handlePointerExit);
    document.documentElement.addEventListener('mouseleave', handlePointerExit);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('resize', syncCanvasSize);

    const attachMql = (mql: MediaQueryList | null) => {
      if (!mql) return;
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleMediaChange);
      } else {
        mql.addListener(handleMediaChange);
      }
    };
    const detachMql = (mql: MediaQueryList | null) => {
      if (!mql) return;
      if (typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', handleMediaChange);
      } else {
        mql.removeListener(handleMediaChange);
      }
    };

    attachMql(hoverFineMql);
    attachMql(reducedMotionMql);

    return () => {
      stopLoop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      themeObserver?.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointercancel', handlePointerExit);
      window.removeEventListener('blur', handlePointerExit);
      document.documentElement.removeEventListener('mouseleave', handlePointerExit);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('resize', syncCanvasSize);
      detachMql(hoverFineMql);
      detachMql(reducedMotionMql);
    };
  }, [
    preset,
    color,
    spacing,
    dotSize,
    activeDotSize,
    baseOpacity,
    activeOpacity,
    interactionRadius,
    surface,
    interactive,
    edgeFade,
  ]);

  const maskValue = initialPreset.edgeFadeMask;

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      className={className}
      style={{
        position: fixed ? 'fixed' : 'absolute',
        inset: 0,
        pointerEvents: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
        zIndex: 0,
        ...(maskValue !== 'none'
          ? {
              maskImage: maskValue,
              WebkitMaskImage: maskValue,
            }
          : {}),
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
        }}
      />
    </div>
  );
}
