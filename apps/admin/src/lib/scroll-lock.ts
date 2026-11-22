'use client';

import { useEffect } from 'react';

const scrollLocks = new WeakMap<HTMLElement, { count: number; previousOverflow: string }>();

function lockElementScroll(element: HTMLElement): void {
  const lock = scrollLocks.get(element);
  if (lock) {
    lock.count++;
  } else {
    scrollLocks.set(element, { count: 1, previousOverflow: element.style.overflow });
    element.style.overflow = 'hidden';
  }
}

function unlockElementScroll(element: HTMLElement): void {
  const lock = scrollLocks.get(element);
  if (lock && --lock.count === 0) {
    element.style.overflow = lock.previousOverflow;
    scrollLocks.delete(element);
  }
}

export function lockBodyScroll({ viewportOnly = false } = {}): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const elements = viewportOnly
    ? [document.documentElement]
    : [document.documentElement, document.body];
  elements.forEach(lockElementScroll);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    elements.forEach(unlockElementScroll);
  };
}

/**
 * React hook to lock viewport scroll while `locked` is true.
 * Viewport-only locking preserves sticky descendants of the body.
 */
export function useScrollLock(locked: boolean, { viewportOnly = false } = {}): void {
  useEffect(() => {
    if (!locked) return;
    return lockBodyScroll({ viewportOnly });
  }, [locked, viewportOnly]);
}
