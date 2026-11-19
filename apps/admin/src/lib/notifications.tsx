'use client';
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { CheckCircle2, X, AlertTriangle, Info, Loader2 } from 'lucide-react';
import { actionSuccess, AdminActionKey, friendlyError, normalizeApiError } from './admin-feedback';
import { emptyNotifications, Notification, NotificationStore } from './notification-store';

const NotificationContext = createContext<NotificationStore | null>(null);
const fallbackNotificationStore = new NotificationStore();
function useStore() {
  const store = useContext(NotificationContext);
  return store || fallbackNotificationStore;
}
export function useNotifications() {
  const store = useStore();
  return useMemo(
    () => ({
      notify: (content: Pick<Notification, 'kind' | 'title' | 'description'>) =>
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
export function Toast({ item }: { item: Notification }) {
  const store = useStore();
  useEffect(() => {
    if (!item.expiresAt) return;
    const timer = setTimeout(
      () => store.dismiss(item.id),
      Math.max(0, item.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [item.id, item.expiresAt, store]);
  return (
    <div
      data-toast={item.kind}
      data-pending={item.pending || undefined}
      className="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-sm animate-toast-slide-in"
    >
      <span aria-hidden="true" className="mt-0.5">
        {item.pending ? (
          <Loader2 className="h-4 w-4 animate-spin text-brand-600 motion-reduce:animate-none" />
        ) : item.kind === 'success' ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        ) : item.kind === 'error' || item.kind === 'warning' ? (
          <AlertTriangle className="h-4 w-4 text-rose-600" />
        ) : (
          <Info className="h-4 w-4 text-brand-600" />
        )}
      </span>
      <div className="min-w-0 flex-1 break-words">
        <p className="font-semibold text-slate-900">{item.title}</p>
        {item.description && <p className="mt-0.5 text-xs text-slate-600">{item.description}</p>}
      </div>
      <button
        type="button"
        aria-label="Đóng thông báo"
        onClick={() => store.dismiss(item.id)}
        className="rounded p-1 text-slate-500 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
export function Toaster() {
  const store = useStore();
  const items = useSyncExternalStore(store.subscribe, store.getSnapshot, () => emptyNotifications);
  return (
    <section
      aria-label="Thông báo thao tác"
      className="fixed inset-x-3 top-3 z-[100000] space-y-2 pointer-events-none sm:left-auto sm:right-4 sm:top-4 sm:w-96"
    >
      <div aria-live="polite" aria-relevant="additions text" className="space-y-2">
        {items
          .filter((n) => n.kind !== 'error')
          .map((item) => (
            <Toast key={item.id} item={item} />
          ))}
      </div>
      <div aria-live="assertive" aria-relevant="additions text" className="space-y-2">
        {items
          .filter((n) => n.kind === 'error')
          .map((item) => (
            <Toast key={item.id} item={item} />
          ))}
      </div>
    </section>
  );
}
export const AdminToaster = Toaster;
