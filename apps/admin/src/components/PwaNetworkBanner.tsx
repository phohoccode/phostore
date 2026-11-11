'use client';

import React, { useEffect, useRef, useState } from 'react';
import { WifiOff, Wifi, RefreshCw } from 'lucide-react';
import { usePwa } from '@/lib/pwa-context';

export function PwaNetworkBanner() {
  const { isOnline } = usePwa();
  const wasOfflineRef = useRef(false);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setShowReconnected(false);
      return;
    }

    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setShowReconnected(true);
      const timer = setTimeout(() => setShowReconnected(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [isOnline]);

  if (isOnline && !showReconnected) {
    return null;
  }

  if (!isOnline) {
    return (
      <div
        role="region"
        aria-label="Trạng thái kết nối mạng"
        aria-live="polite"
        className="sticky top-0 z-[60] bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900"
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span className="font-medium">
              Mất kết nối mạng. Dữ liệu hiển thị có thể chưa được cập nhật — vui lòng kiểm tra kết nối trước khi thao tác.
            </span>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100/70 transition-colors shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Trạng thái kết nối mạng"
      aria-live="polite"
      className="sticky top-0 z-[60] bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-xs text-emerald-900"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wifi className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span className="font-medium">Đã khôi phục kết nối mạng.</span>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-semibold hover:bg-emerald-100/70 transition-colors shrink-0"
        >
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
          <span>Tải lại</span>
        </button>
      </div>
    </div>
  );
}

