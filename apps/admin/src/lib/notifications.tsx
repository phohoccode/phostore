'use client';
import React, { createContext, useContext, useMemo, useState } from 'react';
import { actionSuccess, AdminActionKey, friendlyError, normalizeApiError } from './admin-feedback';
import { Notification, NotificationStore } from './notification-store';

const NotificationContext = createContext<NotificationStore | null>(null);
const fallbackNotificationStore = new NotificationStore();

export function useNotificationStore() {
  const store = useContext(NotificationContext);
  return store || fallbackNotificationStore;
}

export function useNotifications() {
  const store = useNotificationStore();
  return useMemo(
    () => ({
      notify: (content: Pick<Notification, 'kind' | 'title' | 'description' | 'action' | 'dedupeKey'>) =>
        store.push(content),
      pending: (action: AdminActionKey, description?: string, dedupeKey: string = action) =>
        store.push({ kind: 'info', title: 'Đang xử lý', description, pending: true, dedupeKey }),
      success: (action: AdminActionKey, context?: string, id?: string) => {
        const content = { kind: 'success' as const, ...actionSuccess(action, context) };
        return id ? store.resolve(id, content) : store.push(content);
      },
      error: (error: unknown, action: AdminActionKey = 'generic', id?: string) => {
        const e = normalizeApiError(error);
        const content = {
          kind: 'error' as const,
          title: action === 'clipboard' ? 'Không thể sao chép' : 'Chưa hoàn tất thao tác',
          description: friendlyError(error, action),
          dedupeKey: `${action}:${e.code}:${e.reasonCodes.join(',')}`,
        };
        return id ? store.resolve(id, content) : store.push(content);
      },
      info: (title: string, description?: string) =>
        store.push({ kind: 'info', title, description }),
      warning: (title: string, description: string, dedupeKey?: string) =>
        store.push({ kind: 'warning', title, description, dedupeKey }),
      dismiss: store.dismiss,
    }),
    [store],
  );
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(() => new NotificationStore());
  return <NotificationContext.Provider value={store}>{children}</NotificationContext.Provider>;
}

export const AdminNotificationsProvider = NotificationsProvider;
