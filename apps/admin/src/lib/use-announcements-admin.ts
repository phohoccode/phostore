'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminAnnouncementDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import { useNotifications } from './notifications';
import { useDebouncedValue } from './use-debounced-value';

/**
 * Manages admin announcements list state: search/status/kind/placement filters,
 * paginated fetching with abort fencing, and direct publish/archive actions.
 */
export function useAnnouncementsAdmin() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();

  const [items, setItems] = useState<AdminAnnouncementDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 20;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [kindFilter, setKindFilter] = useState('ALL');
  const [placementFilter, setPlacementFilter] = useState('ALL');
  const debouncedSearch = useDebouncedValue(search);

  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AdminAnnouncementDto | null>(null);
  const [previewItem, setPreviewItem] = useState<AdminAnnouncementDto | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminAnnouncementDto | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  const listRequestRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const fetchAnnouncements = useCallback(
    async (signal?: AbortSignal) => {
      const currentRequestId = ++requestIdRef.current;
      listRequestRef.current?.abort();
      const controller = new AbortController();
      listRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      setIsFetching(true);
      setError(null);

      try {
        const res = await dataProvider.getAnnouncements(
          {
            page,
            limit,
            search: debouncedSearch.trim() || undefined,
            status: statusFilter === 'ALL' ? undefined : statusFilter,
            kind: kindFilter === 'ALL' ? undefined : kindFilter,
            placement: placementFilter === 'ALL' ? undefined : placementFilter,
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted || currentRequestId !== requestIdRef.current) return;

        setItems(res.items);
        setTotalCount(res.total);
      } catch (err: unknown) {
        if (requestSignal.aborted || currentRequestId !== requestIdRef.current) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? (err as { statusCode?: unknown }).statusCode
            : undefined;
        if (statusCode === 401) {
          handleAuthError(err);
          return;
        }
        const message =
          err instanceof Error && err.message ? err.message : 'Không thể tải danh sách thông báo';
        setError(message);
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsFetching(false);
          setIsLoading(false);
        }
      }
    },
    [
      dataProvider,
      page,
      limit,
      debouncedSearch,
      statusFilter,
      kindFilter,
      placementFilter,
      handleAuthError,
    ],
  );

  useEffect(() => {
    void fetchAnnouncements();
  }, [fetchAnnouncements]);

  useEffect(() => {
    return () => {
      listRequestRef.current?.abort();
    };
  }, []);

  const handleArchive = useCallback(async () => {
    if (!archiveTarget) return;
    setIsArchiving(true);
    try {
      await dataProvider.archiveAnnouncement(archiveTarget.id);
      notifications.info('Thành công', 'Đã ẩn thông báo thành công');
      setArchiveTarget(null);
      void fetchAnnouncements();
    } catch (err: unknown) {
      notifications.error(err);
    } finally {
      setIsArchiving(false);
    }
  }, [archiveTarget, dataProvider, fetchAnnouncements, notifications]);

  const handlePublishDirect = useCallback(
    async (item: AdminAnnouncementDto) => {
      try {
        await dataProvider.publishAnnouncement(item.id);
        notifications.info('Thành công', 'Đã phát hành / lên lịch thông báo thành công');
        void fetchAnnouncements();
      } catch (err: unknown) {
        notifications.error(err);
      }
    },
    [dataProvider, fetchAnnouncements, notifications],
  );

  const openCreateDrawer = useCallback(() => {
    setEditingItem(null);
    setDrawerOpen(true);
  }, []);

  const openEditDrawer = useCallback((item: AdminAnnouncementDto) => {
    setEditingItem(item);
    setDrawerOpen(true);
  }, []);

  return {
    items,
    totalCount,
    page,
    setPage,
    limit,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    kindFilter,
    setKindFilter,
    placementFilter,
    setPlacementFilter,
    isLoading,
    isFetching,
    error,
    drawerOpen,
    setDrawerOpen,
    editingItem,
    previewItem,
    setPreviewItem,
    archiveTarget,
    setArchiveTarget,
    isArchiving,
    fetchAnnouncements,
    handleArchive,
    handlePublishDirect,
    openCreateDrawer,
    openEditDrawer,
  };
}
