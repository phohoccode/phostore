'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminOrderDetail, AdminOrderResolutionDto } from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';

interface UseOrderResolutionDataOptions {
  orderId: string | null;
  isOpen: boolean;
  dataProvider: AdminDataProvider;
  handleAuthError: (err: unknown) => boolean;
}

/**
 * Fetches resolution metadata and order details for the resolution drawer while preserving monotonic revisions.
 */
export function useOrderResolutionData({
  orderId,
  isOpen,
  dataProvider,
  handleAuthError,
}: UseOrderResolutionDataOptions) {
  const [resolution, setResolution] = useState<AdminOrderResolutionDto | null>(null);
  const [orderDetail, setOrderDetail] = useState<AdminOrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detailRequest = useRef<AbortController | null>(null);
  useEffect(() => () => detailRequest.current?.abort(), []);

  const fetchDetail = useCallback(
    async (signal?: AbortSignal) => {
      if (!orderId) return;
      detailRequest.current?.abort();
      const controller = new AbortController();
      detailRequest.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      setIsLoading(true);
      setError(null);
      try {
        const [resData, ordData] = await Promise.allSettled([
          dataProvider.getOrderResolution(orderId, { signal: requestSignal }),
          dataProvider.getOrder(orderId, { signal: requestSignal }),
        ]);

        if (requestSignal.aborted) return;

        if (resData.status === 'fulfilled') {
          setResolution((current) => {
            const currentRevision = current?.revision ?? -1;
            const nextRevision = resData.value.revision ?? -1;
            return current && currentRevision > nextRevision ? current : resData.value;
          });
        } else {
          if (handleAuthError(resData.reason)) return;
          setError('Chưa tải được thao tác xử lý. Thử lại.');
        }

        if (ordData.status === 'fulfilled') {
          setOrderDetail(ordData.value);
        }
      } catch (err: unknown) {
        if (requestSignal.aborted) return;
        if (handleAuthError(err)) return;
        setError('Chưa tải được thao tác xử lý. Thử lại.');
      } finally {
        if (!requestSignal.aborted) setIsLoading(false);
      }
    },
    [orderId, dataProvider, handleAuthError],
  );

  useEffect(() => {
    if (isOpen && orderId) {
      const controller = new AbortController();
      void fetchDetail(controller.signal);
      return () => controller.abort();
    }
    setResolution(null);
    setOrderDetail(null);
    setError(null);
  }, [isOpen, orderId, fetchDetail]);

  return {
    resolution,
    setResolution,
    orderDetail,
    isLoading,
    error,
    fetchDetail,
  };
}
