import type { FeedbackKind } from './admin-feedback';
export interface Notification {
  id: string;
  kind: FeedbackKind;
  title: string;
  description?: string;
  action?: { label: string; href: string };
  pending?: boolean;
  dedupeKey?: string;
  expiresAt?: number;
}
type Input = Omit<Notification, 'id' | 'expiresAt'>;
const durationByKind: Record<FeedbackKind, number> = {
  success: 3000,
  info: 4000,
  warning: 5000,
  error: 6000,
};
export const emptyNotifications: Notification[] = [];
export class NotificationStore {
  private items: Notification[] = emptyNotifications;
  private listeners = new Set<() => void>();
  private sequence = 0;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.items;
  private emit() {
    this.listeners.forEach((fn) => fn());
  }
  private withExpiry(input: Input) {
    return {
      ...input,
      expiresAt: input.pending
        ? undefined
        : Date.now() + durationByKind[input.kind],
    };
  }
  push(input: Input): string {
    const existing = input.dedupeKey && this.items.find((n) => n.dedupeKey === input.dedupeKey);
    if (existing) return existing.id;
    const id = `notification-${++this.sequence}`;
    this.items = [...this.items, { ...this.withExpiry(input), id }];
    this.emit();
    return id;
  }
  resolve(id: string, input: Input): string {
    if (!this.items.some((item) => item.id === id)) return id;
    this.items = [...this.items.filter((item) => item.id !== id), { ...this.withExpiry(input), id }];
    this.emit();
    return id;
  }
  dismiss = (id: string) => {
    this.dismissMany([id]);
  };
  dismissMany = (ids: string[]) => {
    const remaining = this.items.filter((item) => !ids.includes(item.id));
    if (remaining.length !== this.items.length) {
      this.items = remaining;
      this.emit();
    }
  };
}
