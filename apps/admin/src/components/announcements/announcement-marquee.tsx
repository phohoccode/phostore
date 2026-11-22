'use client';

import React, { useEffect, useRef, type ReactNode } from 'react';

const MAX_PIXELS_PER_SECOND = 32;
const MIN_DURATION_SECONDS = 28;

export function AnnouncementMarquee({
  children,
  itemClassName,
}: {
  children: (duplicate: boolean) => ReactNode;
  itemClassName: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const updateDuration = () => {
      // The loop travels one of the two equal copies.
      const distance = track.offsetWidth / 2;
      const seconds = Math.max(MIN_DURATION_SECONDS, distance / MAX_PIXELS_PER_SECOND);
      track.style.setProperty('--announcement-marquee-duration', `${seconds}s`);
    };

    updateDuration();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateDuration);
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className="relative flex-1 overflow-hidden min-w-0 [mask-image:linear-gradient(to_right,transparent_0%,black_1.5rem,black_calc(100%-1.5rem),transparent_100%)]"
      title="Di chuột để tạm dừng cuộn"
    >
      <div ref={trackRef} className="animate-marquee-bar py-0.5">
        <div className={`flex shrink-0 items-center pr-8 ${itemClassName}`}>{children(false)}</div>
        <div className={`flex shrink-0 items-center pr-8 ${itemClassName}`} aria-hidden="true">
          {children(true)}
        </div>
      </div>
    </div>
  );
}
