'use client';
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AnimatePresence, motion, useDragControls, useIsPresent, useMotionValue, useReducedMotion } from 'framer-motion';
import { CheckCircle2, CircleX, X, AlertTriangle, Info, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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

const toastSpring = { type: 'spring' as const, stiffness: 500, damping: 36 };
const toastEntry = { type: 'spring' as const, duration: 0.3, bounce: 0.12 };
const toastIcons = {
  success: { Icon: CheckCircle2, className: 'text-emerald-700 dark:text-emerald-400' },
  error: { Icon: CircleX, className: 'text-rose-700 dark:text-rose-400' },
  warning: { Icon: AlertTriangle, className: 'text-amber-700 dark:text-amber-400' },
  info: { Icon: Info, className: 'text-sky-700 dark:text-sky-400' },
  loading: { Icon: LoaderCircle, className: 'text-brand-700 dark:text-brand-300 motion-safe:animate-spin' },
};

export const Toast = React.forwardRef<HTMLDivElement, { item: Notification }>(function Toast({ item }, ref) {
  const store = useStore();
  const isPresent = useIsPresent();
  const reduceMotion = useReducedMotion();
  const dragControls = useDragControls();
  const swipeDirection = useRef(0);
  const x = useMotionValue(0);
  const { Icon, className: iconColor } = toastIcons[item.pending ? 'loading' : item.kind];
  const dismiss = () => store.dismiss(item.id);

  return (
    <motion.div
      ref={ref}
      layout={reduceMotion ? false : 'position'}
      initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: reduceMotion ? { duration: 0 } : {
        default: toastEntry, opacity: { duration: 0.22, ease: 'easeOut' }, layout: toastSpring,
      } }}
      drag={!reduceMotion && isPresent ? 'x' : false}
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      dragMomentum={false}
      dragSnapToOrigin
      dragTransition={{ bounceStiffness: 500, bounceDamping: 36 }}
      style={{ x }}
      onPointerDown={(event) => {
        if (!reduceMotion && isPresent && event.pointerType === 'touch') dragControls.start(event);
      }}
      onDragEnd={(_, { offset, velocity }) => {
        if (Math.abs(offset.x) >= 88 || (Math.abs(offset.x) >= 30 && Math.abs(velocity.x) >= 500)) {
          swipeDirection.current = Math.sign(offset.x);
          dismiss();
        }
      }}
      exit="dismissed"
      variants={{
        dismissed: () => ({
          opacity: 0,
          x: reduceMotion ? 0 : swipeDirection.current * 160,
          y: reduceMotion || swipeDirection.current ? 0 : 8,
          scale: reduceMotion ? 1 : 0.97,
          transition: { duration: reduceMotion ? 0 : 0.18, ease: 'easeIn' },
        }),
      }}
      aria-hidden={!isPresent || undefined}
      data-toast={isPresent ? item.kind : undefined}
      data-toast-exiting={!isPresent || undefined}
      data-pending={item.pending || undefined}
      className={`toast-surface ${isPresent ? 'pointer-events-auto' : 'pointer-events-none'} relative w-full min-w-0 rounded-none border border-slate-200/80 bg-white px-4 py-3.5 pr-[3.625rem] dark:border-slate-700/80 dark:bg-slate-900`}
    >
      <div aria-hidden="true" className="flex items-start gap-2.5">
        <Icon className={`mt-px size-5 shrink-0 ${iconColor}`} />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold leading-5 text-slate-900 dark:text-slate-100">{item.title}</p>
          {item.description && (
            <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-600 dark:text-slate-400">{item.description}</p>
          )}
        </div>
      </div>
      {item.action && isPresent && (
        <Link href={item.action.href} onClick={dismiss} onPointerDownCapture={(event) => event.stopPropagation()}
          className="control-text ml-7 mt-1 text-[13px] font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300">
          {item.action.label}
        </Link>
      )}
      <button
        type="button"
        aria-label="Đóng thông báo"
        disabled={!isPresent}
        onClick={dismiss}
        onPointerDownCapture={(event) => event.stopPropagation()}
        className="control-icon absolute right-2 top-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </motion.div>
  );
});

export function Toaster() {
  const store = useStore();
  const pathname = usePathname();
  const viewportRef = useRef<HTMLDivElement>(null);
  const items = useSyncExternalStore(store.subscribe, store.getSnapshot, () => emptyNotifications);
  const visible = items.slice(-3).reverse();
  const hasItems = items.length > 0;

  useEffect(() => {
    const deadline = Math.min(...items.map((item) => item.expiresAt ?? Infinity));
    if (!Number.isFinite(deadline)) return;
    const timer = setTimeout(() => {
      const now = Date.now();
      store.dismissMany(store.getSnapshot()
        .filter((item) => item.expiresAt !== undefined && item.expiresAt <= now)
        .map((item) => item.id));
    }, Math.max(1, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [items, store]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !hasItems) return;
    const header = document.querySelector<HTMLElement>('header.sticky');
    const update = () => viewport.style.setProperty('--toast-header-height', `${header?.offsetHeight ?? 0}px`);
    update();
    if (!header) return;
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, [hasItems, pathname]);

  return (
    <section aria-label="Thông báo thao tác">
      {(['polite', 'assertive'] as const).map((priority) => (
        <div key={priority} aria-live={priority} aria-relevant="additions text" className="sr-only">
          {items.filter((item) => (item.kind === 'error') === (priority === 'assertive')).map((item) => (
            <p key={item.id}>{item.title}{item.description && `. ${item.description}`}</p>
          ))}
        </div>
      ))}
      <div ref={viewportRef} className="toast-stack pointer-events-none fixed z-[45] flex flex-col gap-2.5 md:flex-col-reverse">
        <AnimatePresence mode="popLayout">
          {visible.map((item) => <Toast key={item.id} item={item} />)}
        </AnimatePresence>
      </div>
    </section>
  );
}
export const AdminToaster = Toaster;
