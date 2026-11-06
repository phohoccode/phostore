import type { FeedbackKind } from './admin-feedback';
export interface Notification {
  id: string;
  kind: FeedbackKind;
  title: string;
  description?: string;
  pending?: boolean;
  dedupeKey?: string;
  expiresAt?: number;
}
type Input = Omit<Notification, 'id' | 'expiresAt'>;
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
        : Date.now() + (input.kind === 'error' || input.kind === 'warning' ? 8000 : 5000),
    };
  }
  push(input: Input): string {
    const existing = input.dedupeKey && this.items.find((n) => n.dedupeKey === input.dedupeKey);
    if (existing) return existing.id;
    const id = `notification-${++this.sequence}`;
    this.items = [...this.items, { ...this.withExpiry(input), id }].slice(-4);
    this.emit();
    return id;
  }
  resolve(id: string, input: Input): string {
    this.items = this.items.map((n) => (n.id === id ? { ...this.withExpiry(input), id } : n));
    this.emit();
    return id;
  }
  dismiss = (id: string) => {
    this.items = this.items.filter((n) => n.id !== id);
    this.emit();
  };
}
