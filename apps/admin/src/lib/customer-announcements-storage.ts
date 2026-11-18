/**
 * Safe local storage manager for Customer announcements dismissal and read state.
 * Gracefully falls back to in-memory sets if localStorage is disabled, blocked, or full.
 */

const memoryStore = new Set<string>();

function getStorageKey(type: 'bar_dismissed' | 'center_read' | 'modal_seen', id: string, revision: number): string {
  return `announcement:${type}:${id}:v${revision}`;
}

function safeGet(key: string): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key) === '1';
    }
  } catch {
    // LocalStorage blocked or throws SecurityError
  }
  return memoryStore.has(key);
}

function safeSet(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, '1');
      return;
    }
  } catch {
    // QuotaExceededError or private mode block
  }
  memoryStore.add(key);
}

export const customerAnnouncementsStorage = {
  isBarDismissed(id: string, revision: number): boolean {
    return safeGet(getStorageKey('bar_dismissed', id, revision));
  },

  dismissBar(id: string, revision: number): void {
    safeSet(getStorageKey('bar_dismissed', id, revision));
  },

  isCenterRead(id: string, revision: number): boolean {
    return safeGet(getStorageKey('center_read', id, revision));
  },

  markCenterRead(id: string, revision: number): void {
    safeSet(getStorageKey('center_read', id, revision));
  },

  markAllCenterRead(items: { id: string; revision: number }[]): void {
    for (const item of items) {
      safeSet(getStorageKey('center_read', item.id, item.revision));
    }
  },

  isModalSeen(id: string, revision: number): boolean {
    return safeGet(getStorageKey('modal_seen', id, revision));
  },

  markModalSeen(id: string, revision: number): void {
    safeSet(getStorageKey('modal_seen', id, revision));
  },

  // Helper for tests to reset in-memory state
  _clearMemory(): void {
    memoryStore.clear();
  },
};
