'use client';

import React, { useEffect, useState, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface HeroTypewriterProps {
  /** Typing speed in ms per character (default: 45ms) */
  speed?: number;
  /** Backspace deletion speed in ms per character (default: 20ms) */
  deleteSpeed?: number;
  /** Pause duration in ms when full text is typed before deleting (default: 1800ms) */
  pauseDelay?: number;
  /** Pause duration in ms when empty before typing again (default: 400ms) */
  startDelay?: number;
  /** Whether the typewriter should loop continuously (default: true) */
  loop?: boolean;
  /** Custom class for highlight text (default: 'text-brand-600') */
  highlightClassName?: string;
  /** Cursor color and styling class (default: 'bg-brand-500') */
  cursorClassName?: string;
  /** Optional custom chunk overrides */
  part1?: string;
  part2?: string;
  part3?: string;
}

const DEFAULT_PART1 = 'Tài khoản AI,';
const DEFAULT_PART2 = 'Phần mềm &';
const DEFAULT_PART3 = 'Công cụ số';

/**
 * HeroTypewriter Component
 *
 * Types the complete PhoStore Hero heading from start to finish:
 * "Tài khoản AI, Phần mềm & Công cụ số"
 * with "Công cụ số" styled in emerald brand accent, and loops smoothly with ~1.8s delay.
 *
 * Key Quality Attributes:
 * 1. Zero CLS: Invisible ghost layout reserver in CSS Grid holds the complete
 *    multi-line layout box from frame 0 across desktop, tablet, and mobile (down to 320px).
 * 2. SEO & A11y: Full semantic SSR heading is read cleanly once by crawlers and screen readers.
 * 3. Prefers-Reduced-Motion: Renders full text immediately with 0 animation when enabled.
 * 4. Memory-safe: All timeouts are reliably cleaned up on unmount.
 */
export function HeroTypewriter({
  speed = 45,
  deleteSpeed = 20,
  pauseDelay = 1800,
  startDelay = 350,
  loop = true,
  highlightClassName = 'text-brand-600',
  cursorClassName = 'bg-brand-500',
  part1 = DEFAULT_PART1,
  part2 = DEFAULT_PART2,
  part3 = DEFAULT_PART3,
}: HeroTypewriterProps) {
  const p1 = part1.normalize('NFC');
  const p2 = part2.normalize('NFC');
  const p3 = part3.normalize('NFC');

  const c1 = Array.from(p1);
  const c2 = Array.from(p2);
  const c3 = Array.from(p3);

  // Character boundary positions
  const chunk1Len = c1.length; // e.g. 13
  const chunk2Start = chunk1Len + 1; // e.g. 14 (after space)
  const chunk2End = chunk2Start + c2.length; // e.g. 24
  const chunk3Start = chunk2End + 1; // e.g. 25 (after space)
  const chunk3End = chunk3Start + c3.length; // e.g. 35
  const totalChars = chunk3End;

  const [charIndex, setCharIndex] = useState(0);
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    // Honor reduced motion preference: show full text immediately without looping
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setCharIndex(totalChars);
      setIsTyping(false);
      return;
    }

    let currentIndex = 0;
    let mode: 'typing' | 'paused-end' | 'deleting' | 'paused-start' = 'typing';
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let isCancelled = false;

    const step = () => {
      if (isCancelled) return;

      if (mode === 'typing') {
        setIsTyping(true);
        currentIndex++;
        setCharIndex(currentIndex);

        if (currentIndex < totalChars) {
          timerId = setTimeout(step, speed);
        } else {
          // Reached full text: pause 1.5s - 2s
          mode = 'paused-end';
          setIsTyping(false);
          if (loop) {
            timerId = setTimeout(() => {
              if (isCancelled) return;
              mode = 'deleting';
              step();
            }, pauseDelay);
          }
        }
      } else if (mode === 'deleting') {
        setIsTyping(true);
        currentIndex--;
        setCharIndex(currentIndex);

        if (currentIndex > 0) {
          timerId = setTimeout(step, deleteSpeed);
        } else {
          // Reached empty: pause briefly before typing again
          mode = 'paused-start';
          setIsTyping(false);
          timerId = setTimeout(() => {
            if (isCancelled) return;
            mode = 'typing';
            step();
          }, startDelay);
        }
      }
    };

    // Initial delay before first stroke
    timerId = setTimeout(() => {
      step();
    }, startDelay);

    return () => {
      isCancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [deleteSpeed, loop, pauseDelay, speed, startDelay, totalChars]);

  // Derive visible slices for each chunk based on charIndex
  const slice1 = c1.slice(0, Math.min(charIndex, chunk1Len)).join('');
  const slice2 =
    charIndex >= chunk2Start
      ? c2.slice(0, Math.max(0, Math.min(charIndex - chunk2Start, c2.length))).join('')
      : '';
  const slice3 =
    charIndex >= chunk3Start
      ? c3.slice(0, Math.max(0, Math.min(charIndex - chunk3Start, c3.length))).join('')
      : '';

  // Determine which chunk holds the cursor
  const activeChunk =
    charIndex < chunk2Start ? 1 : charIndex < chunk3Start ? 2 : 3;

  const renderCursor = () => (
    <span
      className={cn(
        'inline-block w-[2.5px] h-[0.82em] ml-1 rounded-none translate-y-[1px] transition-opacity duration-300 ease-out',
        cursorClassName,
        isTyping ? 'animate-typewriter-cursor' : 'opacity-80',
      )}
      aria-hidden="true"
    />
  );

  return (
    <span className="relative inline-grid grid-cols-1 grid-rows-1 items-baseline font-extrabold">
      {/* Ghost Space Reserver: reserves the exact multi-line layout to guarantee 0 CLS */}
      <span
        className="hero-typewriter-ghost col-start-1 row-start-1 invisible pointer-events-none select-none"
        aria-hidden="true"
      >
        <span className="inline-block">{p1}</span>{' '}
        <span className="inline-block">{p2}</span>{' '}
        <span className={cn('inline-block', highlightClassName)}>
          {p3}
          <span className="inline-block w-[2.5px] ml-1" />
        </span>
      </span>

      {/* Visible Animated Typing Layer */}
      <span
        className="hero-typewriter-animated col-start-1 row-start-1"
        aria-hidden="true"
      >
        <span className="inline-block">
          {slice1}
          {activeChunk === 1 && renderCursor()}
        </span>
        {charIndex >= chunk2Start && ' '}
        <span className="inline-block">
          {slice2}
          {activeChunk === 2 && renderCursor()}
        </span>
        {charIndex >= chunk3Start && ' '}
        <span className={cn('inline-block', highlightClassName)}>
          {slice3}
          {activeChunk === 3 && renderCursor()}
        </span>
      </span>
    </span>
  );
}
