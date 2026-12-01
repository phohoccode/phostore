'use client';

import { useState, useEffect, useCallback, type RefObject } from 'react';

/**
 * Dynamically loads `qrcode` on the client and renders a VietQR payload onto a `<canvas>`.
 */
export function useQrCanvas(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  qrPayload: string | null | undefined,
  options: { width?: number; enabled?: boolean } = {},
): void {
  const { width = 240, enabled = true } = options;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !qrPayload || !canvas) return;

    let cancelled = false;
    void import('qrcode')
      .then(({ default: QRCode }) => {
        if (cancelled) return;
        QRCode.toCanvas(
          canvas,
          qrPayload,
          {
            width,
            margin: 2,
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
          },
          (err) => {
            if (err) {
              console.error('[QRCode] Failed to render VietQR canvas', err);
            }
          },
        );
      })
      .catch((err) => {
        console.error('[QRCode] Failed to load QRCode module', err);
      });

    return () => {
      cancelled = true;
    };
  }, [canvasRef, enabled, qrPayload, width]);
}

/**
 * Tracks remaining seconds until `expiresAt`, ticking once per second while active.
 */
export function useCountdownSeconds(
  expiresAt: string | null | undefined,
  enabled = true,
): number | null {
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled || !expiresAt) {
      setTimeLeftSec(null);
      return;
    }

    const calculateRemaining = () => {
      const diffMs = new Date(expiresAt).getTime() - Date.now();
      return Math.max(0, Math.floor(diffMs / 1000));
    };

    setTimeLeftSec(calculateRemaining());

    const timer = setInterval(() => {
      const remaining = calculateRemaining();
      setTimeLeftSec(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [enabled, expiresAt]);

  return timeLeftSec;
}

export function formatCountdownMmSs(seconds: number | null): string {
  if (seconds === null) return '--:--';
  if (seconds <= 0) return '00:00 (Hết hạn)';
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Writes text to clipboard and exposes which key was copied for 2 seconds.
 */
export function useTransientCopy() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copy = useCallback(async (text: string, key = 'default') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      // Ignore clipboard permission failures gracefully
    }
  }, []);

  return { copiedKey, copy };
}
