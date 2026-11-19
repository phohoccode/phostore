'use client';

import { useEffect } from 'react';

/**
 * Reference-counted window scroll locking for modals, dialogs, and drawers.
 * Locks both document.documentElement and document.body so the viewport
 * scrollbar is completely hidden and background scrolling is disabled,
 * while handling nested overlays gracefully.
 */

let lockCount = 0;
let previousBodyOverflow = '';
let previousDocumentOverflow = '';

export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  if (lockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  }

  lockCount++;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    unlockBodyScroll();
  };
}

export function unlockBodyScroll(): void {
  if (typeof document === 'undefined') return;

  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
    document.documentElement.style.overflow = previousDocumentOverflow;
  }
}

/**
 * React hook to lock viewport scroll while `locked` is true.
 * Automatically restores scroll when `locked` becomes false or component unmounts.
 */
export function useScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    const unlock = lockBodyScroll();
    return unlock;
  }, [locked]);
}
