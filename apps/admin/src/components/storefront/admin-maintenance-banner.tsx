'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, ExternalLink, Settings } from 'lucide-react';
import { MAINTENANCE_BYPASS_HINT_COOKIE } from '@/lib/maintenance-policy';

function hasBypassHintCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie
    .split(';')
    .some((part) => part.trim() === `${MAINTENANCE_BYPASS_HINT_COOKIE}=1`);
}

/**
 * Floating top warning bar shown on the customer storefront ONLY when Website Maintenance Mode
 * is active and the current viewer bypassed it with a verified Admin session.
 * Zero network overhead during normal operation (only verifies when the bypass hint cookie exists).
 */
export function AdminMaintenanceBanner() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!pathname || pathname === '/maintenance' || pathname.startsWith('/admin')) {
      setVisible(false);
      return;
    }
    if (!hasBypassHintCookie()) {
      setVisible(false);
      return;
    }

    let cancelled = false;
    fetch('/api/site-maintenance', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: { enabled?: boolean } } | null) => {
        if (!cancelled) {
          setVisible(Boolean(json?.data?.enabled));
        }
      })
      .catch(() => {
        if (!cancelled) setVisible(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-[60] border-b border-amber-600/30 bg-amber-500 text-amber-950"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="truncate sm:whitespace-normal">
            Website đang bật chế độ bảo trì (HTTP 503) — Chỉ Admin đang đăng nhập mới nhìn thấy
            storefront.
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/maintenance?preview=1"
            className="inline-flex items-center gap-1 bg-white/90 hover:bg-white text-amber-950 px-2.5 py-1 transition-colors"
          >
            <span>Xem trang bảo trì</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1 bg-amber-950 hover:bg-amber-900 text-white px-2.5 py-1 transition-colors"
          >
            <Settings className="w-3 h-3" />
            <span>Quản lý bảo trì</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
